# Track 04 specification

## Skill behaviour

Implement the repository-local `mermaid-diagram-synthesizer` skill. Hydrate current technical context, style guides, and AST contracts before generating source. A request to create a new diagram automatically creates its track; it does not require a separate user invocation of `/conductor:newTrack`.

The generated track contains specification, plan, metadata, index, scoped context, and verification reports. Keep its marker and metadata states consistent with executed evidence. Preserve compatibility with Conductor status, implementation, review, and commit-based revert through the current upstream skills and local Gemini bridge.

## Controller behaviour

Implement `orchestrate-diagram.ts` and `scripts/conductor-gate-runner.ts`. Require a real Mermaid worktree, clean automatic-commit scope, repository lock, exact specification hash, and source preconditions. Support a configured command worker or the explicit Gemini API provider settings. Do not fabricate a provider, model response, or missing credential.

Send each worker only its designated stage context and owned current files. Validate complete returned files, canonical paths, permitted scopes, content limits, and SHA preconditions before applying writes. Stage workers cannot alter harness code, gate thresholds, or unrelated diagrams.

Execute context, grammar, layout, and quality in order. Run all required gates before marking a phase complete. Repair at most five times per phase. A missing or failed report, mismatched exit code, omitted matrix cell, unsupported geometry, or missing baseline fails closed. Retain attempt reports and exact blockers.

After verified phase work, create scoped phase commits. On full completion, refresh the live AST context and archive the track with its evidence. The controller does not publish a package or merge upstream changes.

## Acceptance

Tests cover worker response validation, allowed paths, stale preconditions, phase-gate failure handling, incomplete artifacts, report/exit agreement, and state/registry updates. A true end-to-end acceptance run must use a real provider, create an actual Mermaid diagram, pass all repository and browser gates, and leave verifiable phase commits. A mock worker is useful controller evidence but cannot substitute for that final run.
