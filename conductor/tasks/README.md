# Atomic Conductor task queue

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
