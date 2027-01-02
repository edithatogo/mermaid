# Provider request2 — independent Role 1 correctness/contracts review

## Decision

**Provisional source approval for the exact draft below. No blocking source defect found in this bounded review.** The earlier missing actual-helper regression is restored in source. This is not production acceptance, a native-test pass, provider-response consumption, or completion of the Conductor programme.

The independent read-only binding audit passed **17/17 checks**. No product tests, browser runs, provider/controller calls, CI actions, external comments, or repository edits were performed by this reviewer. Only files in this review directory were written.

## Identity and scope

| Item                          | Exact identity                                                     |
| ----------------------------- | ------------------------------------------------------------------ |
| Request ID                    | `22fe1e36cb5e47778eb21e5f4598b17c`                                 |
| Request SHA256                | `5e42a027a1197dc353ce327ad2b03019b128af797af80b80398b7fe634d1c9f7` |
| Native checkpoint             | `b3805960b3fd2f26939a76a436a5f9f331cc1dd8`                         |
| Draft proposal SHA256         | `49ccaa4ac865de5ec21f13cdd27b0389c5fba9a8c013aa2ff6619d42f111d3fe` |
| Proposal-file manifest SHA256 | `003e03188a37f373a1a72d557d1d6d488e97c34894f8ff55dd2307cbf8f0268e` |
| Independent audit SHA256      | `fe9fc7798d7ee546a532ab07bb74b5d9ade2873851694d3d4435c7fd5933c6c8` |

Candidate: `/workspace/scratch/da2dcf43800f/provider-layout2/worktree`.
Draft and manifest: `/workspace/scratch/da2dcf43800f/evidence/provider-layout2/`.
The complete per-file hashes, original preconditions, current-file hashes, receipt hashes, and check details are in `audit.json`. The reproducible inspection is `audit.py`.

All 49 request file contents match their declared hashes. All 28 proposal paths are unique, canonical, regular files and within the actual controller's layout/production ownership policy: 21 Usecase diagram files and seven specifically permitted native shape files. All 18 existing-file preconditions equal request2; all ten new files declare null preconditions. Every proposed byte sequence matches both the proposal-file manifest and the candidate worktree. The other 31 request files remain unchanged.

All 27 files from response1, SHA256 `9a857cd7271dfef23619fe54c6ab1a40e27033dfcb46d067ec8a04a9598cdbb1`, are byte-identical in this draft. The sole added file is the actual-helper integration regression. Thus the earlier reviewed native lint corrections are retained, and source reuse is explicit. This does not reuse old execution results as new evidence.

## Correctness and contract review

### Parser, database, factory and compatibility

The production lexer, grammar, parser, visitor, model builder, database, types, factory, detector, styles, registration, schema and default-key wiring remain byte-identical to the request. Twenty critical source/wiring records were explicitly bound. Each definition still creates its own DB and parser; renderer binding continues through the native definition factory. No grammar syntax, supported UML relationship, note, JSON, direction, styling, accessible metadata or native registration was removed by this layout proposal.

The old top-level AST publisher now re-exports the canonical parser publisher and its reader type. The added compatibility test requires publisher identity, null-prototype own-key nodes, relationship retention and snapshot independence after DB clear. This is an explicit compatibility entry point, not a second model implementation.

The original prototype-key assertion in the factory test has a spelling-only property-access change. The native actor test's previous rectangle-intersection oracle is intentionally replaced with checks against actual visible paint; dimensions, variants and visible boundary assertions are retained or strengthened. The canonical documentation test still renders every extracted example and still fails on any render error. Its new SVG API stubs belong to that existing structural jsdom test; they do not establish browser geometry acceptance.

### Real paint and edge attachment

`intersectUsecasePaint` traverses actual glyph geometry and evaluates visibility, paint opacity, fill and positive-width stroke with native SVG geometry APIs. It rejects missing measurable paint. The invisible actor rectangle existed before the change and still reserves the full label/glyph layout footprint; it is excluded from the attachment surface. No new invisible shape or virtual geometry is used to satisfy an attachment gate.

The filled-contour fix explicitly distinguishes a target inside a fill from expansion through a visible stroke, so an inward miss is not accepted merely because it lies within filled area. Actor attachment repair retains interior route points and uses the existing native edge builder for marker pullback, curves and Rough paint. Repairs are bounded and remeasured; failure to attach after the bound throws. The hand-drawn ellipse path uses the rendered terminal and native marker trim rather than assuming stored route points equal the visible endpoint.

The actor glyph relocation retains all four variants, business marks, stereotype labels, icon loading and missing-icon fallback. Splitting the awesome actor's compound path preserves its head/body components as actual paint. Ellipse sizing expands for measured label corners. Rough fill changes are visible solid fills and preserve the native outline. The explicit-transparent label-body test preserves a single outline without inventing a fill.

These observations support the implementation approach. Actual attachment, caption, contrast and style outcomes remain execution gates across the required matrix.

### Restored regression: previous ROLE1-REGRESSION-01

`packages/mermaid/src/diagrams/usecase/usecasePaintAttachments.spec.ts` has exact SHA256 **`2a05377f557d43e42a95f0e216b30097a21a04fe67633ff81752707af19697d4`**, matching the omitted five-case historical regression.

It invokes the production attachment helper and its real paint helper. It mocks only native-edge reconstruction and analytic SVG primitives, not the paint intersection result. Detached outside and inside terminals at 85 and 95 must be reconstructed to the real circle boundary at 90; terminals at 88.5, 91.5 and 90 remain unchanged within the existing two-pixel tolerance. Interior route points and unaffected DOM markup are asserted. **The omission is closed in source. Its fresh execution is still required.** The prior historical 17-test replay is not counted as this request's pass.

### Label ownership, caption and documentation preservation

Labels remain on their actual semantic owners. The renderer annotates actual SVG text/HTML label elements, native relationship paths, diagram title and real boundary groups. Adoption of existing boundary children preserves rendered transforms. Actor labels retain external-placement metadata. HTML viewport padding adds a real clipping margin while preserving the text origin and uses an idempotence marker.

The caption verifier requires the exact native basic fixture, changes only its direction to TB, requires both exact captions and all three relationship paths, samples actual screen-transformed paint, and accounts for stroke radius and sampling error. It binds the executed module and every candidate output to captured bytes. The canonical documentation inventory binds all 24 snippets to the unchanged document SHA256 `eeef2451a3f07755f166a2ed46a31fad2a37e8457ac004a9b00bc707c126d063`; no example is removed or rewritten to satisfy the renderer.

The three original browser sources remain exact; original node/edge/label minima never decrease. Boundaries' node minimum increases from seven to nine. There are seven independently specified browser fixtures with exact expected-label inventories, plus three defensive inputs. Grammar remains **1,000 cases / 15 ms / 120,000 ms**. The draft contains no harness, browser-contract, threshold or dependency edit. Root's separately reviewed harness changes are outside this provider-response review.

The request-embedded renderer guide remains byte-identical at SHA256 `f05c687bfd5244c6d579b72d68a04fce93e85e4881fb5f8b02d8acf447769f1c`, so this draft has not recreated the response1 context mismatch.

## Execution evidence observed at review time

| Receipt                       | Observed result                                 | Meaning                                                                                                                     |
| ----------------------------- | ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `capture-initial.json`        | Exit 0; 07:31:04.342–07:31:28.014 UTC; 23.672 s | Actual release capture completed. All 67 recorded source hashes are unchanged before/after and match the current candidate. |
| `native-initial.json`         | Empty/non-JSON receipt                          | No passing execution evidence. Retain original failure/log evidence.                                                        |
| `native-after-storage.json`   | Exit 137; completed 07:30:22.373 UTC; 59.439 s  | Incomplete native qualification; no pass. Recorded source hashes remain bound.                                              |
| `quality-matrix-initial.json` | Exit 137; completed 07:35:02.257 UTC; 191.689 s | Initial full matrix is no longer running and did not pass. Recorded source hashes remain bound.                             |

Release-capture receipt SHA256: `38ac744b183b78e54d71cb68ccd7bcef0323c5e5dc3ac87ff5fa1bf8df81811b`.

The provider has reported a bounded native-profile retry and planned matrix retry without source or threshold changes. This review does not claim a result for either retry. Their final receipts must be checked independently when complete. Exit 137 alone does not establish a code defect or its operating-system cause.

## Receiving conditions

1. Bind the final provider envelope and all 28 source bytes to request2 and preserve these preconditions. Any source delta after this reviewed draft needs delta review; a changed summary or final envelope identity also needs explicit final binding.
2. Obtain a passing fresh native run, including the restored actual-helper regression, with the complete applicable hosted native checks. Keep both failed/incomplete native attempts as evidence.
3. Complete the source-bound 56-cell matrix, the eight caption/documentation cells, applicable quality/security/accessibility/performance and bundle checks. Preserve the killed matrix attempt; no reduced matrix or threshold substitute is approved.
4. Consume the final response through the sequential controller and retain its acceptance/attempt receipts. This source review authorizes no manual acceptance or attempt-budget reset.

**Signed scope:** independent Role 1 static correctness/contracts and source/receipt binding at the exact draft hashes above. Hosted CI, sequential admission and final production acceptance remain outstanding.
