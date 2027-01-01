# T02 production grammar and parser — 1 January 2027

This increment implements the existing T02-09–12 carepath contracts on top of
`a025d67d334c79c22b48913ea8fbdddfd414093f`. The owner explicitly requested completion
of T02 and reconciliation with Conductor and rcagent. The bounded project language
is specified in [carepath-v0.md](../../tracks/track_02_formal_grammar_harness/carepath-v0.md).
It is a labelled directed graph for supplied data, with no clinical interpretation.

## Implementation

The production source contains a named token vocabulary, lexer, five-rule CST
parser, visitor, semantic model builder, factory-bound Mermaid parser interface
and instance-owned database. It uses the actual `runChevrotainParse` helper.
Forward references are resolved after declarations; duplicate identifiers or
metadata and undeclared endpoints reject with structured token locations.
Repeated parsing clears the DB, failures leave it empty, and snapshots are detached.
Metadata uses Mermaid's actual sanitizer and current configuration. One configuration
copy supplies each model replacement; empty text retains the native early-return
semantics. No sanitizer, schema, browser or provider behavior is mocked.

The production validation adapter loads the actual modules with the existing Vite
schema plugin and jsdom. Vite logging goes to stderr, preserving the JSON worker
protocol. Independent lexer validation resolves Chevrotain from the validated
adapter location and constructs a separate lexer with validation explicitly enabled.
This preserves module-local token categories when the installed harness and Mermaid
have separate copies of the same locked dependency.

Literal expectations, the generator and serializer are independent of parser output.
The suite includes lexical, syntactic and semantic rejection, Unicode, emoji,
quoted escapes, all newline forms, comments, metadata, ordering, cycles, references,
clear/reuse and concurrent instance isolation.

## Evidence and remaining qualification

The evidence directory preserves initial failures and subsequent results. Raw log
envelopes retain the original text, byte count and SHA-256; source-binding.json
identifies the exact implementation and test bytes. Earlier dated evidence is unchanged.

The first default monorepo Vitest runs were killed before collecting tests; those
are unavailable startup attempts, not discriminating assertion failures. The scoped
runner then obtained genuine missing-implementation failures. The cross-installation
Chevrotain regression also failed before its repair and passed with the same test bytes.
The scoped runner retains the real DOM and schema environment, with separate strict
source and validation typechecks; it does not replace the hosted full unit workflow.

Local grammar analysis and production regressions pass. The first production fuzz
attempt exceeded 15 ms on an empty graph; reducing repeated full-configuration copies
lowered typical latency, but the second attempt still exceeded 15 ms after 50 valid
cases. Both failures remain recorded. No timing ceiling, case count, seed, sanitizer
or source-location requirement was relaxed. The full hosted run must pass before
T02-12 is qualified.

The canonical local `pnpm build` command was blocked by the execution environment's
IPC socket restriction in the tsx CLI. The same native build/config/type scripts and
out-of-tree package check were executed through Node's supported TypeScript loader.
These results are distinguished from the required canonical hosted build.

The existing acceptance workflow now requires all 34 implemented installed-profile
tasks, positive production test counts with no skips, strict source and validation
types, the unchanged grammar/fuzz/isolation gates, actual Chromium, the complete
harness, canonical package builds and source-bound receipts. The original catalogue
still contains 42 tasks, with 39 applicable to the installed profile. Hosted run and
artifact results are retained by the receiving rcagent repository so they do not
mutate the qualified source commit.

## Review and scope

An independent agent reviewed grammar semantics, real error spans, DB atomicity,
the independent oracle, type boundaries and the module-resolution repair. A second
read-only review confirmed that the configuration-copy optimization retains native
sanitization semantics and found an interface/JSON typing mismatch, repaired using
an inferred record with `satisfies CarepathModel`. This is engineering review by
agents sharing the same project context; it is not clinical validation or independent
human review.

T03-09–10 still own renderer/registration and actual bundle/browser acceptance.
T04-07–09 still require the configured authorised provider sequence. T04-10–12 are
portable-overlay-only tasks. Production diagram acceptance and provider invocation
remain false. To roll back this increment, restore rcagent's prior a025 Gitlink and
its matching recorded checkpoint; no history rewrite is required.
