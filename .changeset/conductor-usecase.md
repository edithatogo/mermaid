---
'mermaid': patch
---

Isolate parser, database and accessibility state for each `usecase-beta` diagram.
Preserve diagram titles through the native Mermaid API, reset instance state
after failed parses, and report lexical and syntax errors with source locations.
