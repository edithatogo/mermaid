# Repair follow-up: source and evidence integrity

Reviewed on 31 December 2026 against workspace commit
`356c24b51a60ecf613c4005831618efa8d7b3bda`. This review covers the uncommitted
browser-loader, lint-integration, generated-document and evidence-retention
repairs identified below. It is a source review, with read-only catalogue and
file-hash comparisons; it does not replace execution receipts.

## Disposition

No source-review blocker was found in the inspected repairs. Fresh task receipts,
full lint execution and the actual hosted Chromium result must still qualify the
final published source. The reviewer did not rerun those suites or infer their
outcome from test definitions.

| Area                   | Reviewed evidence and conclusion                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Native browser loader  | `loadBrowserRuntime()` gives Playwright a string containing a native `import()`, with the module URL encoded by `JSON.stringify`. This keeps host bundler helpers outside the serialized expression. The required default `initialize` and `render` functions are checked before assignment; loading and contract failures propagate. The existing request restrictions, isolated browser context and strict rendering configuration remain.                                                                    |
| VM regression boundary | The new regression uses a separate VM realm and Node's native ESM loader. Its five cases cover a compatible real module, three incompatible exports and a missing module. The test explicitly disclaims Chromium rendering, geometry and security qualification; it does not substitute for the live browser suite.                                                                                                                                                                                             |
| Lint integration       | The ESLint change adds the isolated harness's TypeScript projects for its `.ts` and `.mjs` files. Existing rule objects and ignore patterns remain unchanged. No new lint suppression, TypeScript suppression, test skip or parse-latency exemption was added in the inspected diff. The small dictionary additions retain the spelling rule. Root and harness package scripts, and the harness TypeScript configuration, are unchanged.                                                                        |
| Generated task state   | Marker preservation ignores only empty presentation lines. The embedded digest still covers the full task JSON, and every nonempty line must match the generated task page. A contract change resets the corresponding marker. The `--check` path still compares the full generated text, including blank lines. The added regression preserves accepted state across blank-line formatting and retains the changed-contract reset assertion. Authored text following the managed plan section remains covered. |
| Workflow admission     | The full harness still requires a positive executed test count and zero failed, pending or todo cases. Browser task contracts retain `requireTestsRun`. The task loop now records later outcomes after a failed prerequisite; acceptance still requires all 30 tasks to pass and remain fresh. The unchanged task runner enforces prerequisite receipts, so visiting a dependency is not a passing dependency receipt.                                                                                          |
| Evidence formatting    | `.prettierignore` excludes the historical `validation/` tree and acceptance JSON records whose exact bytes matter. Authored acceptance Markdown, the task catalogue and executable source remain in formatting scope. The workflow checks the complete inventory membership and every recorded SHA-256, rejecting linked files, escaping paths and byte mismatches.                                                                                                                                             |

## Read-only verification performed

- The current catalogue is semantically identical to the catalogue at the
  comparison commit and contains all 42 tasks. Its formatting changed its byte
  hash; earlier receipts must not be relabelled as fresh for these bytes.
- All 37 pre-existing files under `validation/` are byte-identical to the
  comparison commit. Its new inventory matched all 37 files.
- The acceptance inventory matched all 90 files present immediately before this
  review was added, with no missing entry, absent file or mismatched hash.
- Adding this review changes that inventory's membership. The integration owner
  must refresh it after the final evidence and reviews are written and rerun its
  verification before publication. The inventory hash below is the inspected
  pre-review checkpoint, not the final publication inventory.

## Inspected source SHA-256

| File                                                               | SHA-256                                                            |
| ------------------------------------------------------------------ | ------------------------------------------------------------------ |
| `skills/mermaid-diagram-synthesizer/scripts/lib/browser-core.ts`   | `b8187038942b1066e1f45b8e62a4ebd9a05787be34566d8caa38e833e231355d` |
| `skills/mermaid-diagram-synthesizer/tests/browser-runtime.test.ts` | `37862b5c60de202cdb452c8828b3b79a8cd5c2088213f103264917693d9aa4f2` |
| `eslint.config.js`                                                 | `15a5369b985e08fd85af0c49f8b61605ca5d08f00411a6c580ab36da658c38e4` |
| `skills/mermaid-diagram-synthesizer/tsconfig.eslint.json`          | `c797764a6b7379f4c18d928d1ecfc2e7d445435b60a719e550976f7708df57fe` |
| `scripts/generate-task-pages.py`                                   | `5e28785d60b2b101f31bf1210c24f08c5d5b6f074f710108e60c1ea1c6a5325e` |
| `tests/test_task_pages.py`                                         | `00ab8a5f3c5dbaf20d7ab203c8bd62fa7fab0a2116c72af27174d3ba98175433` |
| `scripts/build-gemini-bridge.py`                                   | `c18a7b312e32f5db53da036dc93f53e329a5bcf519cfe6e71845e129f26f8492` |
| `.github/workflows/mermaid-conductor-acceptance.yml`               | `1f5886b4767017431a02c4a7e61e25ae119b0d2d1aac389094e18df9281ad976` |
| `.prettierignore`                                                  | `98022b9f53fb8a88a0b8ceb43c7d7769f1385efad3191ec590a993d0a0b8fb59` |
| `conductor/task-catalog.json`                                      | `0df67de80148ad60fdd06356995e462240cb12f8e7560d9b135c5b8e034dccb4` |
| `validation/sha256.json`                                           | `307b4fe0537a7099ccd6b406679bc906df22bd0dca29d6e1e620e20404e7ccbb` |
| `conductor/acceptance/20261231/sha256.json`                        | `62df090b52c806a69d460bf5e1e4bb9f24cdf025233d3ae40fcfddc2c0b70985` |

The earlier findings and their remediation remain in [review.md](review.md).
Historical timing failures and hosted attempts retain their original status;
this source review neither supersedes them nor accepts a production diagram.
