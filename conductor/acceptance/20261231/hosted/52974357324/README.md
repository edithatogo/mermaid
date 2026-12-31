# Upstream test-environment integration failure

[Unit Tests run 52974357324](https://github.com/edithatogo/mermaid/actions/runs/52974357324),
job `164017805914`, failed at source
`0bc01776347881aeb676cdcae65990bca40575bd`.
The [actual decoded job log](upstream-unit-52974357324.log.json) retains the
400 passing upstream files and seven failing isolated harness files.

The root JSDOM configuration discovered a separately locked Node package. Its
failures included esbuild's cross-realm typed-array invariant, missing isolated
dependencies, and browser-transformed `import.meta.url` reaching Node file APIs.
The separate installed acceptance run executed all 88 harness tests successfully.

The repair adds only `skills/mermaid-diagram-synthesizer/**` to root test discovery's
exclusion list. All seven harness files remain in their original configuration.
The installed acceptance workflow now runs on the same push, pull-request and
merge-group events as upstream Unit Tests, retaining manual dispatch and its
strict positive-test/zero-skip gate. Existing upstream exclusions, coverage
settings, test files and assertions are unchanged.

[The before/after comparison](root-test-discovery-comparison.json) records **408
files before and 401 after**: exactly the seven isolated harness files moved out
of root discovery, with no other deletion or addition. This was a discovery check,
not execution of the 401 files. Its raw lists and logs are retained alongside the
comparison. A new hosted run must verify both the upstream suite and the full
isolated harness on the repaired source.
