# Carepath

```warning
Carepath is in beta. Diagrams start with the `carepath-beta` keyword, and the syntax may still change in a backwards-incompatible way before it is declared stable.
```

Carepath displays a labelled directed graph. Declare named steps and the
transitions between them. It represents the labels and relationships supplied
by the author; it does not interpret clinical decisions or implement a clinical
pathway standard.

This diagram is available in this Conductor workspace contribution. It has not
been released as a standard Mermaid diagram type. New diagram syntax requires
the `-beta` suffix; the earlier unreleased `carepath` prototype header is rejected.

## Basic syntax

```mermaid
carepath-beta
title: "Synthetic steps"
accTitle: "Three labelled steps"
accDescr: "Alpha leads to Beta, then Gamma."
step alpha "Alpha"
step beta "Beta"
step gamma "Gamma"
alpha --> beta "Next"
beta --> gamma "Then"
```

Start with `carepath-beta`. Put each declaration on its own line. A step has a
unique identifier and a double-quoted label. A transition names its source
and target followed by a double-quoted label; use `""` for no visible label.
Identifiers start with a letter or underscore and then contain letters,
digits or underscores. They are case-sensitive.

Labels use JSON string escaping. Unicode and emoji are supported; `\"` inserts
a quote and `\n` starts another displayed line. Labels are plain text.
Blank lines and comments starting with `%%` are allowed. A quoted `%%` remains
part of the label, including directive-shaped text such as `%%{wrap}%%`.
Mermaid directives outside quoted strings still apply normally. LF, CRLF and
CR line endings are accepted.

Rendering follows XML 1.0's character limits. Labels and metadata containing
unsupported control characters, unpaired Unicode surrogates, U+FFFE or U+FFFF
produce a rendering error naming the field and character. The parser and
database retain the original JSON string. Displayed labels and their accessible
names normalize escaped CRLF and CR to LF; supported characters are never
silently replaced.

## Relationships

Declare transitions before or after their steps. Both endpoints must exist
somewhere in the diagram. Duplicate step identifiers and missing endpoints
are errors. Self-loops, directed cycles and multiple transitions between the
same steps are supported. Each transition remains distinct, including repeated
identical declarations. A header-only diagram is valid.

The displayed arrangement is a layout of the supplied graph. It does not
establish causality, effectiveness, temporal order or clinical authority.

## Titles and accessibility

`title:`, `accTitle:` and `accDescr:` each accept one quoted string and may each
appear once. The visible title is included in the SVG bounds, including when
it is wider than the graph. Supply an accessible title and description to
explain the graph's purpose and relationships to readers using assistive tools.

## Appearance

Carepath uses Mermaid's global font, theme and look settings. The `classic`
look draws SVG shapes and the `handDrawn` look uses Rough.js. Both use the same
graph layout and text measurements. Node identifiers and transitions retain
their meaning across looks. The SVG uses the selected theme's background as
well as its node and text colours. No Carepath-specific configuration block is needed.

## Diagnostics

Malformed strings, incomplete statements, duplicate metadata, repeated steps
and missing endpoints are rejected. Parser errors include line and column
information. A failed parse clears that parse's database and does not modify
another retained diagram instance.
