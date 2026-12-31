# Independent review of the shared tooling continuation

The browser implementation and bundle-receipt implementation had separate
owners. Each owner reviewed the other change after implementation. A third
reviewer inspected bundle binding, task instructions and the hosted workflow.
No reviewer staged, committed or published the source.

## Resolved findings

1. A browser reviewer found that relative executable overrides and managed
   browser cache paths could resolve from the harness directory in preflight
   but from the repository root in production. The probe now records its
   module URL, changes to the root passed as a separate argv value, then imports
   Playwright. Three subprocess regressions failed before this correction and
   passed afterward, including a repository path containing spaces.
2. The workflow review required the new dated evidence directory and complete
   SHA-256 inventory before publication. Both are included in this source.
3. Initial lint warnings on executable override selection were resolved while
   retaining empty-string fallback and explicit-invalid-path failure semantics.
   No lint rule or acceptance threshold was disabled.

## Reviewed behavior

- Browser preflight uses the same actual launch helper as browser sessions,
  including Playwright-managed headless shell selection. Normal completion
  closes the browser before reporting success; failure diagnostics do not echo
  provider environment values or child stderr. A seven-second watchdog takes
  the normal Node exit path so Playwright's installed exit cleanup runs before
  the eight-second outer deadline.
- The receipt runner reads the same manifest fields as the real bundle quality
  gate. It binds baseline content as an input and candidate content as an
  output, detects manifest path rebinding, rejects missing/non-file/unsafe
  bindings and checks for changes after verification. Dependent receipts lose
  freshness when either snapshot changes.
- Generated task instructions declare the manifest-derived candidate write
  scope. T04-07 binds the shared browser implementation and locked dependency
  identity. The hosted smoke step exercises only browser readiness and keeps
  provider and production acceptance false.
- The original quality gates still validate actual snapshot contents,
  referenced built artifacts, build identity and bundle limits. Synthetic
  receipt and launch fixtures do not satisfy those production contracts.

## Validation interpretation

The final focused browser check executed 10 Python cases and 12 TypeScript
cases, with zero skipped TypeScript cases. The latter includes four launch
selection cases, three Python-to-Node configuration cases and five existing
browser-runtime cases. The focused receipt suite executed 33 cases. The
generated-page suite executed three cases. These are subsets of the full
Python and hosted harness suites, not additional independent totals.

The local browser-only probe is retained as `smoke_fail`. The stalled-page
cleanup observation is a non-browser fixture. Live Chromium and complete task
qualification therefore remain the responsibility of the actual hosted run
for the published source. No production or provider task is marked complete.
