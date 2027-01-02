---
description: 'Draw synthetic directed graphs with labelled steps, transitions, Unicode text and accessible descriptions.'
---

# Carepath

```warning
Carepath is in beta. Its syntax and rendering may change between releases.
```

Carepath is a project-defined notation for synthetic directed graphs. It records supplied steps and labelled relationships. It has no clinical decision semantics and does not implement a clinical pathway, BPMN or NSGC pedigree standard. Its standards scope is the SVG representation and accessibility semantics described below.

Use the `carepath-beta` header while this diagram type is in beta.

This diagram is available in this Conductor workspace contribution. It has not been released as a standard Mermaid diagram type. The public Mermaid API rejects the earlier unreleased `carepath` prototype header; the internal grammar retains that form for its frozen compatibility contracts.

## A complete example

Start with `carepath-beta`, declare each step with a unique identifier and a quoted label, then connect identifiers using `-->` and a quoted transition label.

```mermaid-example
carepath-beta
title: "Synthetic report review"
accTitle: "Report review graph"
accDescr: "Draft connects to reference checking; reference checking connects to archiving."
step draft "Draft report"
step check "Check references"
step archive "Archive report"
draft --> check "Ready"
check --> archive "Complete"
```

## Statements

Each statement occupies one physical line. Blank lines, spaces, tabs and `%%` comments are allowed. A comment ends at the next line break; `%%` inside a quoted label remains text. LF, CRLF and CR line endings are accepted.

| Statement                            | Meaning                                                     |
| ------------------------------------ | ----------------------------------------------------------- |
| `carepath-beta`                      | Required first statement, after any blank or comment lines. |
| `step id "Label"`                    | Declare a step and its visible label.                       |
| `source --> target "Label"`          | Declare a directed transition and its visible label.        |
| `title: "Title"`                     | Set the optional visible diagram title.                     |
| `accTitle: "Accessible title"`       | Set a short accessible name for the graphic.                |
| `accDescr: "Accessible description"` | Explain the graph's content and relationships in text.      |

Identifiers are case-sensitive and follow `[A-Za-z_][A-Za-z0-9_]*`. Labels use JSON double-quoted strings. A step identifier may be declared only once. Both transition endpoints must be declared somewhere in the document; declarations may appear after the transition that references them.

Each metadata statement is optional and may appear at most once. Duplicate metadata, duplicate step identifiers, missing endpoints and incomplete statements are errors. Every transition requires a quoted label; `""` creates a transition without a visible label.

Mermaid frontmatter can provide a default title. A title passed to `mermaid.mermaidAPI.getDiagramFromText(source, { title: "Title" })` overrides the frontmatter title. An inline `title:` statement overrides either default; `title: ""` suppresses the visible title. Without a supplied title, no visible title is shown.

## Unicode and line breaks

Step, transition and title text can contain Unicode. Use JSON escapes such as `\"` for a quotation mark, `\\` for a backslash and `\n` for a line break. Raw line breaks inside quoted strings are invalid.

```mermaid-example
carepath-beta
title: "Synthetic multilingual handover\nRésumé — 東京"
accTitle: "Multilingual engineering handover"
accDescr: "Preparation connects to independent review, with long multilingual labels on the steps and transition."
step prepare "Prepare the complete résumé for the regional engineering team\nÉquipe de Lyon — 東京 🧭"
step review "Review the multilingual appendix and the supplied measurements\n確認 — Καλημέρα"
prepare --> review "Share the complete supporting material for independent review\nÉléments joints — 資料"
```

Labels are measured before their containers are laid out. There is no automatic line wrapping; add `\n` where a line should break. The displayed glyphs depend on the fonts available in the browser.

Step and transition labels are plain text. Text such as `<em>Example</em>` appears literally. Metadata passes through Mermaid's text sanitiser; use plain text for titles and descriptions as well.

Rendering follows XML 1.0's character limits. Labels and metadata containing unsupported control characters, unpaired Unicode surrogates, U+FFFE or U+FFFF produce a rendering error naming the field and character. The parser and database retain the original JSON string. Displayed labels and their accessible names normalize escaped CRLF and CR to LF; supported characters are never silently replaced.

## Cycles, self-loops and parallel transitions

A graph can contain cycles, self-loops, multiple transitions between the same pair of steps and disconnected steps. Repeated identical transition declarations remain separate transitions. An arrow records only the relationship supplied by the author; it does not infer timing, causation or a decision.

```mermaid-example
carepath-beta
title: "Synthetic review feedback"
accTitle: "Review graph with feedback and an independent record"
accDescr: "Draft has two separate transitions to check. Check can return to draft, loop to itself, or reach archive. The independent record has no transitions."
step draft "Draft"
step check "Check"
step archive "Archive"
step detached "Independent record"
draft --> check "First review"
draft --> check "Second review"
check --> draft "Revise"
check --> check "Recheck"
check --> archive "Accept"
```

## Appearance

Carepath provides the `classic` and `handDrawn` looks through Mermaid's existing configuration. Both use measured rectangular label containers. The hand-drawn look adds Rough.js outlines without changing the graph's steps or transitions. Colours come from the active Mermaid theme.

The SVG also uses the selected theme's background. Visible titles and transition labels remain separate from graph nodes, with their own measured containers and explicit ownership. The SVG bounds include the title even when it is wider than the graph.

Layout is automatic and left to right. The syntax does not provide custom node shapes, subgraphs, HTML labels, click handlers or per-step styling.

## Accessibility and standards scope

Provide both `accTitle` and `accDescr`. Describe significant branches, repeated transitions, cycles and disconnected components in the description rather than relying on their visual positions.

Mermaid associates the accessible name and description with the generated SVG using `aria-labelledby` and `aria-describedby`. The outer graphic uses `graphics-document`, the structured graphic role defined by the [WAI-ARIA Graphics Module](https://www.w3.org/TR/graphics-aria-1.0/#graphics-document). The SVG `title` and `desc` elements provide descriptive content as defined in the [SVG document structure specification](https://www.w3.org/TR/SVG11/struct.html#DescriptionAndTitleElements). The separate `title:` statement creates visible text; it does not replace an accessible description.

Text and its filled container must have sufficient contrast. [WCAG 2.2, Success Criterion 1.4.3](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) specifies at least 4.5:1 for ordinary text and 3:1 for qualifying large text. Check any custom theme against the actual rendered foreground and background colours.

These SVG, role, description and text-contrast requirements define a rendering profile. They are not a claim of complete WCAG 2.2 conformance or clinical, BPMN or NSGC notation compliance. Browser automation cannot establish the accessibility of every authored graph or embedding page. Review the supplied descriptions, keyboard and screen-reader experience of the surrounding page, custom fonts and styles, and the diagram at the size users will read it.

A header-only document is valid and produces an empty canvas. Add steps and meaningful descriptions to communicate a graph.
