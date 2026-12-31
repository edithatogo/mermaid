# Primary sources and inspected revisions

Repository claims in this project are grounded in the inspected Mermaid revision `7a027f757cbecf87d93cb7da591506b66f6f134d` and Conductor revision `6e8f9a860bcdd6a2c423473c12e745200688c633`. `ast-contracts.json` supplies source hashes and declaration evidence. External documentation below describes the relevant libraries and standards; it does not establish that an unrun local check passed.

## Mermaid source

- [Root manifest and scripts](https://github.com/mermaid-js/mermaid/blob/7a027f757cbecf87d93cb7da591506b66f6f134d/package.json)
- [Mermaid package manifest](https://github.com/mermaid-js/mermaid/blob/7a027f757cbecf87d93cb7da591506b66f6f134d/packages/mermaid/package.json)
- [Diagram, DB, parser, and loader interfaces](https://github.com/mermaid-js/mermaid/blob/7a027f757cbecf87d93cb7da591506b66f6f134d/packages/mermaid/src/diagram-api/types.ts)
- [Chevrotain wrapper](https://github.com/mermaid-js/mermaid/blob/7a027f757cbecf87d93cb7da591506b66f6f134d/packages/mermaid/src/diagrams/common/parser/runChevrotainParse.ts)
- [Shared accessibility helper and its state](https://github.com/mermaid-js/mermaid/blob/7a027f757cbecf87d93cb7da591506b66f6f134d/packages/mermaid/src/diagrams/common/commonDb.ts)
- [Viewport helper](https://github.com/mermaid-js/mermaid/blob/7a027f757cbecf87d93cb7da591506b66f6f134d/packages/mermaid/src/rendering-util/setupViewPortForSVG.ts)
- [Default theme factory](https://github.com/mermaid-js/mermaid/blob/7a027f757cbecf87d93cb7da591506b66f6f134d/packages/mermaid/src/themes/theme-default.js)
- [Configuration schema](https://github.com/mermaid-js/mermaid/blob/7a027f757cbecf87d93cb7da591506b66f6f134d/packages/mermaid/src/schemas/config.schema.yaml)
- [Diagram registration](https://github.com/mermaid-js/mermaid/blob/7a027f757cbecf87d93cb7da591506b66f6f134d/packages/mermaid/src/diagram-api/diagram-orchestration.ts)
- [Release build helpers](https://github.com/mermaid-js/mermaid/blob/7a027f757cbecf87d93cb7da591506b66f6f134d/.esbuild/util.ts)
- [New-diagram contributor documentation](https://github.com/mermaid-js/mermaid/blob/7a027f757cbecf87d93cb7da591506b66f6f134d/packages/mermaid/src/docs/community/new-diagram.md)

## Conductor source

- [Current plugin README](https://github.com/gemini-cli-extensions/conductor/blob/6e8f9a860bcdd6a2c423473c12e745200688c633/README.md)
- [Plugin descriptor](https://github.com/gemini-cli-extensions/conductor/blob/6e8f9a860bcdd6a2c423473c12e745200688c633/plugin.json)
- [Implementation skill](https://github.com/gemini-cli-extensions/conductor/blob/6e8f9a860bcdd6a2c423473c12e745200688c633/skills/conductor-implement/SKILL.md)

## Verification references

- [Chevrotain: resolving grammar errors](https://chevrotain.io/docs/guide/resolving_grammar_errors.html). Its analysis identifies configured lookahead and grammar problems; successful analysis is not a universal semantic-correctness proof.
- [fast-check introduction](https://fast-check.dev/docs/introduction/). Property testing generates cases and shrinks failures; retain seeds and independent expected values.
- [esbuild metafile API](https://esbuild.github.io/api/#metafile). Use actual output/module metadata and emitted bytes for bundle analysis.
- [W3C explanation of WCAG 2.1 contrast minimum](https://www.w3.org/WAI/WCAG21/Understanding/contrast-minimum.html). The relevant text thresholds are 4.5:1 and 3:1 for qualifying large text; a passing subset of automated checks does not establish complete WCAG conformance.
