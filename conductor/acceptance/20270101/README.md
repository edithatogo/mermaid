# Shared tooling continuation — 1 January 2027

This continuation repairs browser readiness and bundle-artifact receipt binding
on top of `59baaad3910778091ea6f05c932940df7a129e67`. That previous source's
30-task hosted qualification remains bound to its own commit and run. The
original four-track plan still contains 42 tasks; this change does not create
a production diagram or configure a synthesis provider.

## Implemented behavior

- Preflight and the browser harness use the same Playwright launch helper.
  The canonical executable override takes precedence over the legacy override;
  with neither set, Playwright chooses its managed browser. Explicit invalid
  overrides fail rather than silently selecting another executable.
- The preflight loads the installed harness loader, then resolves relative
  browser executables and managed caches from the repository root before
  importing Playwright. Its real smoke page has a five-second launch bound,
  a seven-second Node cleanup watchdog and the existing eight-second outer
  deadline. It closes the browser normally and retains fail-closed diagnostics.
- T03-10's optional `bundleManifest` names an already declared input. Its exact
  `bundle.baseline` path and bytes become a receipt input; `bundle.candidate`
  becomes a receipt output. Verification, queue readiness and later freshness
  checks resolve the same manifest. Missing or changed artifacts and malformed,
  escaped, linked or non-file bindings cannot keep a receipt current.
- Generated task instructions explain these roles and candidate write scope.
  T04-07 now binds the shared browser source and its locked dependencies.
- The existing hosted workflow invokes the actual browser-only preflight probe
  after installing Chromium. This step does not invent provider configuration
  or claim full T04-07 readiness. All original browser, build, lint, task and
  provenance gates remain required.

## Evidence boundary

The local logs retain the initial failing regressions and subsequent checks.
Log envelopes preserve the original UTF-8 text, byte count and SHA-256. The
`source-binding.json` file identifies the exact implementation and test bytes
examined locally; `sha256.json` inventories this dated evidence directory.
Earlier acceptance directories and their inventories are unchanged.

Local fixture success is not a live Chromium pass. The local environment does
not have a usable Chromium installation. The explicit probe result records
that limit. Genuine browser execution and the complete 30-task installed
sequence must run in the existing hosted workflow against the newly published
source. Its actual artifact is retained by the receiving rcagent repository,
so archiving the result does not alter the qualified source commit.

The independent review covers bundle freshness, source-bound instructions,
the actual browser launch path and bounded cleanup. A review found that
relative browser paths previously resolved from different directories; the
repair and discriminating regression are retained with the original failures.

## Remaining tasks

T02-09–12 and T03-09–10 require a concrete production language, independent
semantic examples and actual baseline/candidate builds. The example `carepath`
specification alone does not supply these. T04-07–09 additionally require an
explicitly configured authorised worker or provider/model. This continuation
does not invoke either. T04-10–12 apply only to the portable overlay profile.
