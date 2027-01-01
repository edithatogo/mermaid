#!/usr/bin/env python3
"""Reconcile immutable low-context task instructions and the four Conductor plans."""
from __future__ import annotations

import argparse
import hashlib
import importlib.util
import json
from pathlib import Path
import re
import shlex
import sys

START = '<!-- conductor:atomic-tasks:start -->'
END = '<!-- conductor:atomic-tasks:end -->'


def validate(catalog: dict, runner: Path) -> list[dict]:
    spec = importlib.util.spec_from_file_location('conductor_task_runner', runner)
    if spec is None or spec.loader is None:
        raise ValueError(f'Unable to load task validator: {runner}')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module.validate(catalog)


def page(task: dict) -> str:
    contract_digest = hashlib.sha256(json.dumps(task, sort_keys=True).encode()).hexdigest()
    paths = lambda xs: '\n'.join(f'- `{value}`' for value in xs) or '- None'
    env = ' '.join(f'{key}={shlex.quote(value)}' for key, value in task.get('environment', {}).items())
    prefix = (env + ' ') if env else ''
    checks = '\n\n'.join(f'```bash\n{prefix}{shlex.join(command)}\n```' for command in task['verify'])
    bundle_section = ''
    edit_scope = 'No other source or shared-core files may be modified. Source outside the declared paths requires a separately owned task/track update.'
    if task.get('bundleManifest'):
        bundle_section = f'''

## Manifest-bound bundle artifacts

Read the exact workspace-relative paths from `{task['bundleManifest']}`:

- `bundle.baseline` is a required receipt input. Preserve this baseline snapshot.
- `bundle.candidate` is a required receipt output. The task may write this candidate snapshot at its manifest-declared path.
- Each snapshot also binds its adjacent `metafile.json`, `source-inputs.json`, and every emitted output artifact, including lazy chunks.
- Candidate physical source files are receipt inputs and must match their captured hashes. Historical baseline sources retain their captured identity.
- `browser.module` must equal the candidate snapshot entry.

Both paths must resolve to regular files within this checkout, without symlinks.
Changing either path or its file content invalidates the receipt. Artifact,
source-manifest, or candidate-source drift also invalidates it. Missing or
malformed bindings block verification; a generated track ID does not change
these roles.'''
        edit_scope = 'No source or shared-core files outside the declared paths and manifest-bound candidate artifacts may be modified. Other edits require a separately owned task/track update.'
    selected_tests = task.get('requireTestsRunFor', [])
    test_admission = ''
    if selected_tests:
        test_admission = '\n\nThe following exact commands additionally require positive executed tests and zero failures, skips, pending cases or todos:\n\n' + paths(shlex.join(command) for command in selected_tests)
    return f'''# {task['id']} — {task['title']}

**Owner track:** `{task['track']}`
**Dependencies:** {', '.join(f'`{value}`' for value in task['dependsOn']) if task['dependsOn'] else 'None'}
**Execution scope:** `{task.get('executionScope', 'both')}` (`overlay` = portable source package; `installed` = Mermaid checkout; `both` = either).
**Contract SHA-256:** `{contract_digest}`
**State:** Pending independent verification in this target checkout; historical fixture evidence is not a completion receipt.

## Single bounded change

{task['description']}

## Read only the relevant context

{paths(task['reads'])}

## Permitted edits

{paths(task['writes'])}

{edit_scope}

## Prerequisites (must exist on this checkout)

{paths(task['inputs'])}{bundle_section}

## Test-first command

Write or strengthen a failing regression in the permitted test scope **before** implementing the change. Verify that it detects the intended failure. Then execute:

```bash
{shlex.join(task['testFirst'])}
```

## Verification (execute in this order)

{checks}

The noninteractive task verifier first executes the declared **test-first** command,
then all verification commands in order. It uses timeouts, no shell interpretation,
and a SHA-256 receipt binding inputs, read-only context and owned outputs. This
verifies a passing test-first command; the agent must separately capture the
initial failing RED test before implementation:

```bash
python3 scripts/conductor-task.py --verify {task['id']}
```

## Admission and failure

**Success:** {task['success']}{test_admission}

**Blocked or failed:** {task['blockedAction']}

Never check the plan item off solely because a file exists, a synthetic fixture passed, or a browser case was skipped. Verify current inputs and the recorded gate evidence first.
'''


def plan_block(tasks: list[dict], previous: str = '', unchanged: set[str] | None = None) -> str:
    # Regeneration owns task descriptions and links, not accepted task state.
    # Only markers inside the existing managed section are carried forward.
    states: dict[str, str] = {}
    for marker, task_id in re.findall(r'^- \[([ x~!])\] \[(T\d{2}-\d{2}) — ', previous, re.M):
        if task_id in states:
            raise ValueError(f'Duplicate atomic task in plan: {task_id}')
        states[task_id] = marker if task_id in (unchanged or set()) else ' '
    lines = [START, '', '## Atomic task contracts (independent checkout receipts)', '',
             'These tasks are a finer-grained acceptance layer over the historical implementation plan.',
             'The default `[ ]` does not invalidate already documented fixture checks; only a current',
             'source-bound receipt can justify checking an atomic task off. Select the next ready task',
             'with `python3 scripts/conductor-task.py --next`, implement only its allowed files,',
             'and verify it via `--verify TASK_ID` before proceeding.', '']
    for t in tasks:
        marker = states.get(t['id'], ' ')
        lines.append(f"- [{marker}] [{t['id']} — {t['title']}](../../tasks/{t['id']}.md) — `python3 scripts/conductor-task.py --verify {t['id']}`")
    lines += ['', END]
    return '\n'.join(lines) + '\n'


def docs_for(root: Path, tasks: list[dict]) -> dict[Path, str]:
    desired: dict[Path, str] = {root / 'conductor/tasks' / (t['id'] + '.md'): page(t) for t in tasks}
    for track in dict.fromkeys(t['track'] for t in tasks):
        target = root / 'conductor/tracks' / track / 'plan.md'
        prior = target.read_text(encoding='utf8')
        track_tasks = [t for t in tasks if t['track'] == track]
        unchanged = set()
        for task in track_tasks:
            task_page = root / 'conductor/tasks' / (task['id'] + '.md')
            # Blank presentation lines do not change a task contract. Its full
            # embedded digest and every nonempty line must still match.
            if (task_page.is_file() and not task_page.is_symlink()
                    and [line for line in task_page.read_text(encoding='utf8').splitlines() if line]
                    == [line for line in page(task).splitlines() if line]):
                unchanged.add(task['id'])
        if START in prior and END in prior:
            before, tail = prior.split(START, 1)
            previous, after = tail.split(END, 1)
            block = plan_block(track_tasks, previous, unchanged)
            suffix = '\n' + after.lstrip('\n') if after.strip() else ''
            desired[target] = before.rstrip() + '\n\n' + block + suffix
        elif START in prior or END in prior:
            raise ValueError(f'Incomplete managed task section: {target}')
        else:
            block = plan_block(track_tasks)
            desired[target] = prior.rstrip() + '\n\n' + block
    desired[root / 'conductor/tasks/README.md'] = '''# Atomic Conductor task queue

Each `Txx-yy.md` is a single executable verification contract paired with exactly one
`conductor/task-catalog.json` entry. The catalog defines the dependency DAG and
source ownership; the page describes the bounded change and its test-first,
verification and failure protocol. Execute only one task at a time.

```bash
python3 scripts/conductor-task.py --check
python3 scripts/conductor-task.py --next
python3 scripts/conductor-task.py --verify T01-01
python3 scripts/conductor-task.py --list
```

Receipts are stored under `conductor/.runtime/task-receipts/` and include the
test-first result, source hashes for inputs, read-only context and outputs,
exact command arguments, exit statuses and diagnostics. A receipt passes only
when the test-first and all verification commands genuinely exit zero, every
declared source remains unchanged and all dependency receipts are fresh. A track's
metadata or prior documentation is **not** an executable receipt. A missing
upstream checkout, provider or browser must be recorded as blocked.

The verification runner is intentionally not a code generator, dependency
installer or Git committer. Follow each task's specific implementation scope
with TDD, then run its checks and update the Conductor plan/registry only
following confirmed evidence. The autonomous Mermaid diagram orchestrator
remains the separate controlled generation pathway.
'''
    return desired


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', type=Path, default=Path(__file__).resolve().parents[1])
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument('--check', action='store_true')
    mode.add_argument('--write', action='store_true')
    args = parser.parse_args()
    root = args.root.resolve()
    try:
        catalog = json.loads((root / 'conductor/task-catalog.json').read_text(encoding='utf8'))
        tasks = validate(catalog, Path(__file__).resolve().with_name('conductor-task.py'))
        required = docs_for(root, tasks)
        stale: list[str] = []
        for path, text in required.items():
            if path.is_symlink():
                raise ValueError(f'Refusing linked task document: {path}')
            if path.exists() and path.read_text(encoding='utf8') == text:
                continue
            stale.append(str(path.relative_to(root)))
            if args.write:
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_text(text, encoding='utf8')
        status = 'written' if args.write else ('current' if not stale else 'stale')
        print(json.dumps({'schemaVersion': 1, 'status': status,
                          'tasks': len(tasks), 'changed': stale}, indent=2))
        return 2 if status == 'stale' else 0
    except (OSError, ValueError, KeyError, TypeError) as error:
        print(json.dumps({'schemaVersion': 1, 'status': 'blocked', 'reason': str(error)}))
        return 2


if __name__ == '__main__':
    sys.exit(main())
