# Engineering and autonomy guidelines

## Continue when the next action is established

Do not ask for routine phase approvals. The user's request authorizes the implementation work described by its track. When a required gate succeeds, record the result and continue to the next pending task. The project workflow takes precedence over generic interactive checkpoints in the upstream Conductor skill.

Treat actual access controls, missing credentials, an unavailable browser, and missing source evidence as concrete execution conditions. Record a blocker instead of pretending a gate ran. Do not convert the absence of permission for an unrelated destructive action into a request to approve the whole workflow.

## Keep evidence close to decisions

Each completed task needs an actual command result or a directly inspectable artifact. Include the relevant source revision and input hashes where those determine the result. Distinguish infrastructure unit tests, synthetic fixture validation, and real Mermaid diagram acceptance.

Do not label finite fuzzing or sampled SVG analysis a mathematical proof. Do not claim production readiness from scaffolding, a clean TypeScript compile, or the existence of test files alone. Keep failure details useful: file, line, column, gate, seed, coordinates, threshold, expected value, and observed value.

## Preserve the repository

Add only the dependencies required by the harness, isolated in its private package. Do not upgrade Mermaid's production dependencies as a side effect. Keep generated diagrams local; reuse established rendering and parser helpers rather than adding a parallel engine. Preserve unrelated instructions and edits. Do not change a gate, fixture expectation, acceptance threshold, or build option simply to make a candidate pass.

## Bound repair work

Each synthesis phase has at most five attempts. Feed structured diagnostics from the previous attempt into the next one. A repeated failure should produce a narrower diagnosis, not a longer unbounded loop. Exhaustion creates a blocked track with an exact failed command and evidence path.

## Keep the product clear

Expose a usable diagram syntax, accurate examples, accessibility semantics, and theme behaviour. Do not expose internal model prompts, gate plumbing, or telemetry as diagram-user features. Keep documentation about user syntax separate from contributor verification instructions.

## Commit verified work

Use `conductor(track): task` messages for controller phase commits. Stage the active track, its generated diagram, and its justified wiring/configuration/docs changes. Never include unrelated working-tree changes or rewrite existing history. A commit records a verified result; it is not itself evidence that all gates passed.
