# Track 02 specification

## Deliverables

Implement `verify-grammar.ts`, `fuzz-grammar.ts`, and `verify-db-isolation.ts`, backed by typed adapter contracts, strict manifest loading, a supervised child process, and JSON reports. The verifier must construct real Chevrotain lexer/parser instances, reject validation bypasses and grammar/lexer defects, and retain source-location diagnostics.

The grammar adapter supplies the production token vocabulary, parser and DB factories, production parse entry point, independently generated expected snapshots, serializer, invalid inputs, isolation cases, and seven required feature cases. Every snapshot includes accessibility metadata.

The fuzzer runs at least 1,000 valid cases and 1,000 token mutations with a reproducible seed. It checks expected semantics and parse/serialize round trips. Valid mutations may succeed; rejected mutations require reliable source locations. Timing violations fail rather than silently changing the budget.

The DB gate exercises fresh and reused instances, repeated clearing, sequential parsing, and asynchronous interleaving in one V8 isolate. Its negative fixtures include shared accessibility state even when nodes appear instance-local. Supervision must terminate a synchronous hang, which an in-process timeout promise cannot do.

## Acceptance

Positive fixtures pass. Unreachable token vocabularies, ambiguous grammars, missing error coordinates, wrong model expectations, hidden non-JSON snapshot state, shared metadata, and a nonterminating parser are rejected. A production adapter must import the diagram's actual parser and DB and cannot replace them with the harness fixture implementation.

## Interpretation

The track identifier retains the requested name `formal_grammar_harness`; its actual evidence consists of Chevrotain analysis and finite property tests. It does not establish universal LL(k) decidability of arbitrary user languages or prove semantic correctness for all possible strings. Timing results describe the tested environment and workload.
