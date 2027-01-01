# @mermaid-js/diagram-bpmn

The BPMN 2.0 diagram plugin for Mermaid v13: lexer, parser, notation rules, layout and SVG renderer for `bpmn`, plus the language facet at `@mermaid-js/diagram-bpmn/language`. It draws process, collaboration and conversation diagrams.

```
bpmn
  start s "Order"
  user task check "Check order"
  end e "Done"
  s --> check --> e
```

`mermaid` already includes it. Install it yourself only when you use `@mermaid-js/mermaid-base` (or `mermaid/slim`):

```js
import mermaid from '@mermaid-js/mermaid-base'; // or 'mermaid/slim'
import { bpmn } from '@mermaid-js/diagram-bpmn';

await mermaid.registerPlugins([bpmn]);
```

Register diagrams on the same `mermaid` instance you render with (`@mermaid-js/mermaid-base` and `mermaid/slim` each have their own default instance).

## Explicit multiple-event membership

A `multiple` or `parallel-multiple` marker does not name its constituent event definitions.
The parser API accepts an optional complete list of their trigger kinds, keyed by event id:

```js
import { parseBpmn } from '@mermaid-js/diagram-bpmn/language';

const result = parseBpmn(
  `bpmn
pool sender
  start begin
  end multiple sent
  begin --> sent
pool receiver
  start parallel-multiple received
  end done
  received --> done
sent -.-> received`,
  {
    multipleEventTriggers: {
      sent: ['message', 'signal'],
      received: ['message', 'timer'],
    },
  }
);
```

This parser-only profile supports `message`, `timer`, `conditional`, `signal`, `error` and
`escalation` members. Each list represents all EventDefinition kinds of that event and must
contain at least two entries. Repeated kinds represent distinct definitions, so
`['message', 'message']` is allowed; their identities and payloads are outside this profile.
The parser copies valid supplied arrays and retains them as `triggerMembers` in its model.
It rejects unknown ids, declarations on other elements, unsupported member kinds, and members
that break the existing event-position or placement rules. Compound `link`, `cancel`,
`terminate` and `compensation` behavior is not supported by this profile; this restriction
does not classify those combinations as universally invalid BPMN.

A message flow still needs the correct sending/receiving roles and must satisfy the existing
pool and endpoint rules. A complete member list containing `message` establishes membership;
one without `message` produces a `BPMN_CONNECTION` error. Without a supplied list, a bare
multiple event remains accepted and its message flow gets a `BPMN_INCOMPLETE` warning that
membership is unverified. An omitted list is never treated as an empty list or as proof of a
message constituent.

Invalid declarations keep their own diagnostics and are not retained as authoritative
members. They do not also produce a missing-membership warning or a membership-absence
connection error. Independent endpoint-role and pool errors still apply, and another
endpoint with genuinely unspecified members still receives its warning.

This option is available to callers of `parseBpmn`; it adds no diagram syntax or front-matter
configuration. The diagram plugin and ordinary text rendering do not supply these lists, so
their bare multiple-event message endpoints retain the unverified-membership warning. The
profile validates message membership within the existing notation subset, not full BPMN
execution or model conformance. See [BPMN 2.0.2, sections 10.5.1–10.5.5](https://www.omg.org/spec/BPMN/2.0.2/PDF).
