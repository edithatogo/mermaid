#!/usr/bin/env python3
"""Mediate one live collaboration-agent response through the existing worker API.

This command does not generate content. An authorised orchestration session must
dispatch the published request to an actual agent and atomically return its reply.
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import stat
import re
import sys
import time
import uuid

REQUEST_LIMIT = 4 * 1024 * 1024
RESPONSE_LIMIT = 2 * 1024 * 1024


def now() -> str:
    return datetime.now(timezone.utc).isoformat().replace('+00:00', 'Z')


def digest(content: bytes) -> str:
    return hashlib.sha256(content).hexdigest()


def save(path: Path, value: object) -> None:
    """Publish complete metadata, so a mediator never reads a partial JSON file."""
    pending = path.with_suffix('.tmp')
    pending.write_text(json.dumps(value, indent=2) + '\n', encoding='utf8')
    pending.rename(path)


def request_from(payload: bytes) -> dict:
    if len(payload) > REQUEST_LIMIT:
        raise ValueError('Worker request exceeds the 4 MiB limit.')
    request = json.loads(payload)
    if (not isinstance(request, dict) or request.get('schemaVersion') != 1
            or not isinstance(request.get('diagramId'), str)
            or not re.fullmatch(r'[a-z][a-z0-9_-]{1,39}', request['diagramId'])
            or request.get('stage') not in ('grammar', 'layout', 'quality')
            or not isinstance(request.get('specification'), str)
            or not request['specification'].strip()
            or len(request['specification']) > 32000
            or not isinstance(request.get('instructions'), str)
            or not isinstance(request.get('contracts'), dict)
            or not isinstance(request.get('currentFiles'), list)
            or not isinstance(request.get('diagnostics'), list)
            or 'context' not in request):
        raise ValueError('Invalid structured worker request.')
    return request


def proposal_from(envelope: object, identity: dict) -> dict:
    if (not isinstance(envelope, dict)
            or set(envelope) != {'schemaVersion', 'requestId', 'requestSha256',
                                 'completedAt', 'provider', 'response'}
            or envelope.get('schemaVersion') != 1
            or any(envelope.get(key) != identity[key]
                   for key in ('requestId', 'requestSha256'))):
        raise ValueError('Response identity does not match this request.')
    try:
        completed = datetime.fromisoformat(envelope['completedAt'].replace('Z', '+00:00'))
        started = datetime.fromisoformat(identity['startedAt'].replace('Z', '+00:00'))
        age = (datetime.now(timezone.utc) - completed).total_seconds()
        if completed < started or age < -5:
            raise ValueError('Invalid completion time.')
    except (KeyError, TypeError, AttributeError, ValueError):
        raise ValueError('Response completion time is invalid or precedes this request.') from None
    provider = envelope['provider']
    if (not isinstance(provider, dict)
            or set(provider) != {'kind', 'taskName', 'model', 'modelRevision'}
            or provider['kind'] != 'chatgpt-collaboration-agent'
            or not isinstance(provider['taskName'], str)
            or not re.fullmatch(r'/root/[a-z0-9_]+(?:/[a-z0-9_]+)*', provider['taskName'])
            or any(value is not None and (not isinstance(value, str) or not value.strip())
                   for value in (provider['model'], provider['modelRevision']))):
        raise ValueError('Missing or invalid provider provenance.')
    response = envelope['response']
    if (not isinstance(response, dict) or set(response) != {'summary', 'files'}
            or not isinstance(response['summary'], str) or not response['summary'].strip()
            or not isinstance(response['files'], list) or not 1 <= len(response['files']) <= 40):
        raise ValueError('Response requires a summary and 1–40 complete proposed files.')
    paths: set[str] = set()
    for file in response['files']:
        file_path = file.get('path') if isinstance(file, dict) else None
        raw_parts = file_path.split('/') if isinstance(file_path, str) else []
        posix_path = PurePosixPath(file_path) if isinstance(file_path, str) and file_path else None
        if (not isinstance(file, dict) or set(file) != {'path', 'content', 'previousSha256'}
                or not isinstance(file_path, str) or not file_path
                or '\x00' in file_path or '\\' in file_path
                or posix_path is None or posix_path.is_absolute()
                or any(part in ('', '.', '..') for part in raw_parts)
                or not isinstance(file['content'], str) or not file['content'].strip()
                or file_path in paths
                or (file['previousSha256'] is not None
                    and (not isinstance(file['previousSha256'], str)
                         or not re.fullmatch(r'[a-f0-9]{64}', file['previousSha256'])))):
            raise ValueError('Invalid complete-file proposal.')
        paths.add(file_path)
    return response


def unfinished_request(directory: Path, payload: bytes) -> tuple[Path, dict] | None:
    matches: list[tuple[Path, dict]] = []
    for candidate in directory.iterdir():
        if candidate.is_symlink():
            raise ValueError('Provider request directory cannot be a symlink.')
        final = candidate / 'receipt.json'
        if not candidate.is_dir() or final.exists() or final.is_symlink():
            continue
        pending = candidate / 'pending.json'
        if pending.is_symlink():
            raise ValueError('Pending provider record cannot be a symlink.')
        if not pending.is_file():
            continue
        metadata_path = candidate / 'request-metadata.json'
        request_path = candidate / 'request.json'
        for path in (metadata_path, request_path):
            if path.is_symlink() or not path.is_file() or path.stat().st_size > REQUEST_LIMIT:
                raise ValueError('Pending worker request requires bounded regular files.')
        identity = json.loads(metadata_path.read_bytes())
        original = request_path.read_bytes()
        if (not isinstance(identity, dict) or identity.get('schemaVersion') != 1
                or not re.fullmatch(r'[a-f0-9]{32}', candidate.name)
                or identity.get('requestId') != candidate.name
                or identity.get('requestSha256') != digest(original)):
            raise ValueError('Pending worker request identity is corrupt.')
        if original == payload:
            matches.append((candidate, identity))
    if len(matches) > 1:
        raise ValueError('Multiple pending directories match the exact worker request.')
    return matches[0] if matches else None


def run_request(payload: bytes, root: Path, timeout: float = 110,
                poll_seconds: float = 0.1, mode: str = 'sync') -> dict:
    request = request_from(payload)
    if not 0 < timeout <= 110 or not 0 < poll_seconds <= 1:
        raise ValueError('Worker deadlines must remain bounded at 110 seconds.')
    if mode not in ('sync', 'deferred'):
        raise ValueError('Worker mode must be sync or deferred.')
    root = root.resolve()
    directory = root
    for component in ('conductor', '.runtime', 'provider-requests'):
        directory /= component
        if directory.is_symlink():
            raise ValueError('Provider runtime directory cannot be a symlink.')
        directory.mkdir(exist_ok=True, mode=0o700)
    previous = unfinished_request(directory, payload) if mode == 'deferred' else None
    if previous:
        directory, identity = previous
    else:
        request_id = uuid.uuid4().hex
        directory /= request_id
        directory.mkdir(mode=0o700)
        identity = {
            'schemaVersion': 1, 'requestId': request_id,
            'requestSha256': digest(payload), 'startedAt': now(),
            'diagramId': request['diagramId'], 'stage': request['stage'],
            'timeoutSeconds': timeout, 'mode': mode,
        }
        (directory / 'request.json').write_bytes(payload)
        save(directory / 'request-metadata.json', identity)
    receipt = {**identity, 'status': 'waiting', 'diagramAccepted': False}
    start = time.monotonic()
    try:
        path = directory / 'response.json'
        while time.monotonic() - start < timeout:
            if path.is_symlink():
                raise ValueError('Provider response must be a regular file, not a symlink.')
            if path.exists():
                flags = os.O_RDONLY | getattr(os, 'O_NOFOLLOW', 0) | getattr(os, 'O_NONBLOCK', 0)
                try:
                    fd = os.open(path, flags)
                except OSError as open_error:
                    raise ValueError('Provider response must be a regular file, not a symlink.') from open_error
                with os.fdopen(fd, 'rb') as handle:
                    if not stat.S_ISREG(os.fstat(handle.fileno()).st_mode):
                        raise ValueError('Provider response must be a regular file of at most 2 MiB.')
                    content = handle.read(RESPONSE_LIMIT + 1)
                if len(content) > RESPONSE_LIMIT:
                    raise ValueError('Provider response exceeds the 2 MiB limit.')
                (directory / 'received-response.json').write_bytes(content)
                receipt['responseSha256'] = digest(content)
                envelope = json.loads(content)
                response = proposal_from(envelope, identity)
                (directory / 'accepted-response.json').write_bytes(content)
                receipt.update({
                    'status': 'response_received', 'responseSha256': digest(content),
                    'proposalSha256': digest(json.dumps(response, sort_keys=True).encode()),
                    'provider': envelope['provider'], 'providerCompletedAt': envelope['completedAt'],
                    'provenanceLimit': 'Identity is reported by the mediating session; verify its live agent dispatch separately. Receiving a response does not establish diagram acceptance.',
                })
                return response
            if mode == 'deferred':
                pending = {
                    'schemaVersion': 1, 'status': 'awaiting_provider',
                    'requestPath': str((directory / 'request.json').relative_to(root)),
                    'requestSha256': identity['requestSha256'],
                }
                receipt['status'] = 'awaiting_provider'
                if not (directory / 'pending.json').exists():
                    save(directory / 'pending.json', pending)
                return pending
            time.sleep(min(poll_seconds, max(0, timeout - (time.monotonic() - start))))
        raise TimeoutError('No live provider response arrived before the worker deadline.')
    except (OSError, ValueError, TimeoutError) as error:
        receipt.update({'status': 'failed', 'error': str(error)})
        raise
    finally:
        if receipt['status'] != 'awaiting_provider':
            receipt.update({'finishedAt': now(), 'wallSeconds': time.monotonic() - start})
            save(directory / 'receipt.json', receipt)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', type=Path, default=Path.cwd())
    args = parser.parse_args()
    try:
        response = run_request(sys.stdin.buffer.read(REQUEST_LIMIT + 1), args.root,
                               mode=os.environ.get('CONDUCTOR_AGENT_WORKER_MODE', 'sync'))
    except (OSError, ValueError, TimeoutError) as error:
        print(f'Agent worker blocked: {error}', file=sys.stderr)
        return 2
    print(json.dumps(response))
    return 75 if response.get('status') == 'awaiting_provider' else 0


if __name__ == '__main__':
    raise SystemExit(main())
