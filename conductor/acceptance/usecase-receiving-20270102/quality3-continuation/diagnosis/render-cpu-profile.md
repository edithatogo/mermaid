# Production rendering CPU profile

## Measured finding

The authorized hand-drawn `02-system-boundaries` cell spends most of its rendering time inside **`intersectUsecasePaint` → `atLength`**, whose core operation is the native SVG **`element.getPointAtLength(offset)`** query. The browser CPU profiler attributes **31.378242 seconds** to this closure during a **36.2243-second** `runtime.render` call. That is **86.6%** of the measured render-call wall duration. Font readiness and animation frames contribute only milliseconds.

This provides evidence for a production repair in **`packages/mermaid/src/diagrams/usecase/usecasePaintGeometry.ts`**, SHA-256 **3952d3ed0f2b622d808cfb4878bf66e829f4aa0b02f600b725c73d17b2833a3b**. It does not justify relaxing geometry checks or optimizing the shared sampler based on the earlier unconfirmed hypothesis.

## Exact binding and method

The source/request checkpoint is **7e7281deb54c42befae81e3c0e4cdb0dd42f7823**, request2 **1f44857473ec4fbd8b5b02bedf5c4101**, SHA-256 **74d05c7dcbf1cde86ce9e7d99a0802a1c2ad9da665f4e98eda92e0ee059b535e**. The retained candidate is the actual native run **53280807623** release capture from **c5ebbdd804a67d76e808f7c76757bd01fc8aaf67**, input manifest **8877fd8e1b9df9fdd644ea1061ea28202467bdba83ed10fcc571bfee516217d5**. The exact fixture source SHA is **2c3edbfdf07f755b4d86deb1c718fbcc15512f1c930b55fc2255e67c6b8f2cc8**.

The follow-up used one fresh browser context for **handDrawn/default**. It kept the same configuration and source, and instrumented only the temporary wrapper around the same browser operations. It recorded native browser phase boundaries and profiled `runtime.render`; no geometry sampling, security corpus, provider/controller or task verification ran. The original two-cell evidence and copied harness hashes were rechecked and remain unchanged.

| Browser phase          | Measured duration |
| ---------------------- | ----------------: |
| `runtime.initialize`   |         36.100 ms |
| `runtime.render`       |      36224.300 ms |
| `insertSvgAndBind`     |          2.600 ms |
| `document.fonts.ready` |          9.200 ms |
| `twoAnimationFrames`   |         21.800 ms |

The successful diagnostic completed in **47.129 seconds** with exit0, no timeout, no termination signals and no browser errors/dialogs/blocked requests. Node was **v24.24.0** with its default **2,348,810,240-byte** heap limit and no `NODE_OPTIONS` override. Chromium **159.0.8154.6** and the existing exact locked dependencies were reused. Its supervisor limit was **120 seconds**.

## CPU attribution

The browser profile contains **18288 samples** over **36.613533 seconds**. SHA-256: **5a18fe72b3b88662c3e32ca4a26bf4406660fe07a343d5223c255c421054428c**. The dominant executed closure is:

```ts
const atLength = (offset: number) => transformPoint(toOwner, element.getPointAtLength(offset));
```

In the actual browser-served `chunk-T2S4KAQJ.mjs`, this is `r=>U(y,o.getPointAtLength(r))`, line1/column2473 (one-based). The captured executed-source SHA-256 is **511f48d07977f0e3673a3b93a988a621dd49ab7232bb9a1bd0a7c838a3603345**. Five retained call-stack contexts reach this closure, including ELK's `node.intersect` work and the Usecase renderer's terminal attachment work. The source loop queries many arc-length offsets and refines the best point on each attachment call.

This profile attributes time to the closure, which includes native geometry queries and coordinate transformation. It is not an exact per-call stopwatch or call-count measurement. The transform helper has much smaller sampled self-time; the dominant operation at the retained source location is `getPointAtLength`. Browser metrics record roughly 34.728 seconds of task duration,0.037 seconds of layout and 0.020 seconds of style recalculation during the profile window.

## Preserved diagnostic failure

The first temporary wrapper launch failed before rendering: a string-valued async function was evaluated without invocation. No `runtime.render` phase occurred, and SVG lookup timed out. It exited1 after **39.193 seconds**. The original wrapper, raw logs, profile and receipt are retained under the parent diagnostic directory. Only the temporary wrapper was corrected to invoke its expression explicitly and verify returned phase data. This instrumentation failure is not attributed to Mermaid, and is not hidden behind the successful retry.

## Consequence for implementation and qualification

The provider now has a measured production bottleneck to address within the allowed file scope. Any optimization must preserve real glyph paint, current transforms, closest-paint attachment semantics and visible actor variants; it must retain the existing native attachment tests and exact acceptance budgets. This profile made no production repair.

The earlier two-cell diagnostic independently recorded two hand-drawn actor point-collapse geometry failures. This render-only follow-up did not repeat those audits and does not erase that blocker. The full unchanged 56-cell quality gate, security and bundle checks, provider acceptance, and all 39 task receipts remain required. Native workflow green still describes an `awaiting_provider` handoff, not production acceptance.

## Limitations and reproduction

This is one representative cell, and CPU profiling adds overhead: the earlier unprofiled hand-drawn render phase took 25.929 seconds while this instrumented render call took 36.2243 seconds. Use the call-stack attribution to select the repair, not the absolute duration as a portable performance guarantee. Native configuration was preserved without adding a Rough.js seed; each actual SVG is retained separately.

The evidence ZIP includes both diagnostic attempts, immutable copied candidate output, exact harness/package/lock, CPU profiles, executed sources, native phase journal, wrapper commands and reproduction instructions. Dependency directories and symlinks are excluded. The original two-cell report/ZIP retain their original hashes.
