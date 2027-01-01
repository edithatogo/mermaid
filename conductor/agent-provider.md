# Existing-session synthesis provider

The existing command-worker interface can use an authorised ChatGPT
collaboration agent without configuring another API account. The mailbox bridge
only transports an actual response; it does not generate files, replay stored
proposals or claim that a provider call occurred.

```sh
export CONDUCTOR_WORKER_COMMAND='["python3","scripts/conductor-agent-worker.py"]'
```

Use this only while an active orchestration session can dispatch the requests.
The controller supplies public source and synthetic examples through stdin.
Before invocation, disclose the existing session provider, the exposed model
identity and any unavailable immutable model revision. No new API key, account,
provider installation or paid commitment is part of this adapter.

## One live request

The worker writes a unique directory under
`conductor/.runtime/provider-requests/<request-id>/`. Read its complete
`request-metadata.json` and exact `request.json`. Dispatch that request to an
actual collaboration agent, with its supplied stage context and instructions.
The agent must return a dynamic complete-file proposal with current content
hashes. Do not supply canned proposal files or copy an earlier response.

Write the following envelope to `response.tmp`, then atomically rename it to
`response.json` in that request directory:

```json
{
  "schemaVersion": 1,
  "requestId": "copy the exact new requestId",
  "requestSha256": "copy the exact requestSha256",
  "completedAt": "actual completion timestamp in UTC",
  "provider": {
    "kind": "chatgpt-collaboration-agent",
    "taskName": "/root/actual_dispatched_agent",
    "model": "actual exposed session model, or null if unavailable",
    "modelRevision": null
  },
  "response": {
    "summary": "Describe the proposed stage change",
    "files": [
      {
        "path": "the allowed repository-relative path",
        "content": "the complete proposed file",
        "previousSha256": null
      }
    ]
  }
}
```

The strings above explain the fields; they are not runnable acceptance evidence.
Use the existing content SHA-256 instead of `null` for an existing file.
Use JSON `null` for an unavailable model identity or immutable revision; do not
invent either. Retain the actual agent dispatch and completion in the receiving
record, because a mailbox's provider declaration alone cannot attest to them.

The worker waits at most **110 seconds**, within the controller's 120-second
worker deadline. Each invocation has a random identity and exact request hash.
It rejects stale/mismatched identities, pre-request completion times, symlinks,
oversized or incomplete proposals and missing provenance. It preserves an
immutable copy of the accepted response and a receipt for every dispatched
success or failure. Only the original `{summary, files}` proposal is emitted on
stdout. The existing controller remains responsible for allowed paths, content
preconditions, application, fixed phase gates and acceptance.

## Evidence and limits

Retain `request.json`, `request-metadata.json`, `received-response.json`,
`accepted-response.json` (when valid) and `receipt.json`, including failed
invocations. Their hashes bind the transport
observation to source-bearing inputs and the provider's returned files. A
`response_received` receipt is never a diagram acceptance result. T04-08 still
requires actual sequential gates and verified phase commits; T04-09 still
requires the independent archive auditor and real build artifacts.

The installed Codex CLI was also examined as a potential command provider. It
reported `Logged in using ChatGPT`, but three actual startup probes failed
before model completion because its managed home was read-only. The detailed
failure was `failed to initialize in-process app-server client: Read-only file
system (os error 30)`. No provider result is inferred from that login status.
The session bridge does not move credentials, change managed restrictions or
relabel those failures as successful CLI executions.

Run transport regressions with:

```sh
python3 -m unittest discover -s tests -p 'test_agent_worker.py'
```

Those tests use labelled protocol fixtures. They establish transport behaviour,
not actual model execution, synthesis quality, or production acceptance.
