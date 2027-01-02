# Native shared-browser failure and correction

The shared checkpoint b5b414fabab0c12b9725283c60fd96aaecb7c67b failed Installed runs [53303807930](https://github.com/edithatogo/mermaid/actions/runs/53303807930) and [53303813858](https://github.com/edithatogo/mermaid/actions/runs/53303813858) before production qualification. The PR run passed 441 of 442 harness tests. Its remaining test compared the old exact report shape, which did not include the newly retained seed and capture. Native lint also required an equivalent optimized numeric regex in the marker regression.

The two-file correction preserves every original geometry expectation and owner/clipping assertion. It separately verifies seed 42 and every one of nine capture manifests, SVGs and samples against their input identity, exact path, byte length and SHA-256. Actual Chromium 159 executed the two complete test files: **60 passed, zero failed, skipped or todo**. Type checking and formatting passed. The independent review approves these exact source hashes for publication.

The original 30 infrastructure task definitions, full catalogue, production source, 62 pending provider preimages, control and response remain unchanged. Existing T03-06 and T03-10 own these tests; no infrastructure was added. Full GitHub verification of the corrected source and all production/provider acceptance remain pending.

## Retained evidence

The Library archive [mermaid-conductor-shared-native-failure-repair-20270102.zip](https://chatgpt.com/library?file_id=libfile_fde3_f-effe86c417d48191bb6bf55146c512ba_605af75a60648191a02355f2b028b722&account_id=personal) retains both original failed native ZIPs, complete decoded logs, 74 indexed files, the source correction, actual focused test receipts and independent review. Its SHA-256 is `7ac9a6119953851138f1b235b4dea72132d65532b39db9f7cdfe064ce9f1b78a`; its size is 395,478 bytes.

Local focused engineering fixtures do not establish production acceptance. Failed native attempts are preserved separately from the successful focused correction.
