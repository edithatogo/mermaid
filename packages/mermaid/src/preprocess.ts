import { getConfig } from './config.js';
import { cleanupComments } from './diagram-api/comments.js';
import { detectors, detectType } from './diagram-api/detectType.js';
import { extractFrontMatter } from './diagram-api/frontmatter.js';
import { directiveRegex } from './diagram-api/regexes.js';
import type { DiagramCode, DiagramMetadata } from './diagram-api/types.js';
import utils, { cleanAndMerge, removeDirectives } from './utils.js';

const processFrontmatter = (code: string) => {
  const { text, metadata } = extractFrontMatter(code);
  const { displayMode, title, config = {} } = metadata;
  if (displayMode) {
    // Needs to be supported for legacy reasons
    if (!config.gantt) {
      config.gantt = {};
    }
    config.gantt.displayMode = displayMode;
  }

  return { title, config, text };
};

// The earliest match wins: JSON strings protect their contents, while a real
// directive consumes its own quoted arguments. Raw line breaks cannot be part of
// a JSON string, so an unmatched quote in a comment cannot hide the next line.
const literalDirectiveRegex = new RegExp(
  // eslint-disable-next-line no-control-regex -- JSON excludes unescaped U+0000 through U+001F.
  /"(?:\\.|[^\x00-\x1F"\\])*"/.source + '|' + directiveRegex.source,
  'gi'
);

/**
 * Preprocess the given code by cleaning it up, extracting front matter and directives,
 * cleaning and merging configuration, and removing comments.
 *
 * Returns a {@link DiagramCode} object exposing `raw`, `cleaned`, `withComments`,
 * and `frontmatterLineOffset`. Diagrams that do not opt into inline-position
 * capture continue to use `cleaned` and see no behavioural change.
 *
 * @param code - The code to preprocess.
 * @returns The object containing the preprocessed code, title, and configuration.
 */
export function preprocessDiagram(code: string) {
  const rawCode = code;
  code = code.replace(/\r\n?/g, '\n');
  let literalText: boolean | undefined;
  // Probe only after normalizing line endings: native comment detection uses LF.
  // Unknown types retain the legacy path and raise their usual error at parse.
  try {
    literalText = detectors[detectType(code, getConfig())].literalText;
  } catch {
    // Preprocessing also accepts text before its diagram is registered.
  }
  // Legacy parsers require single-quoted HTML attributes. Literal grammars keep
  // their own JSON quoting intact instead.
  const normalizedCode = literalText
    ? code
    : code.replace(
        /<(\w+)([^>]*)>/g,
        (match, tag, attributes) => '<' + tag + attributes.replace(/="([^"]*)"/g, "='$1'") + '>'
      );
  const frontMatterResult = processFrontmatter(normalizedCode);
  code = frontMatterResult.text;
  const directiveCode = literalText
    ? code.replace(literalDirectiveRegex, (match) => (match.startsWith('"') ? '""' : match))
    : code;
  const initDirective = utils.detectInit(directiveCode) ?? {};
  const wrapDirectives = utils.detectDirective(directiveCode, 'wrap');
  if (Array.isArray(wrapDirectives)) {
    initDirective.wrap = wrapDirectives.some(({ type }) => type === 'wrap');
  } else if (wrapDirectives?.type === 'wrap') {
    initDirective.wrap = true;
  }
  const config = cleanAndMerge(frontMatterResult.config, initDirective);
  const withComments = literalText
    ? code.replace(literalDirectiveRegex, (match) => (match.startsWith('"') ? match : ''))
    : removeDirectives(code);
  const cleanedCode = cleanupComments(withComments);

  // Compute the number of lines occupied by frontmatter so that Jison @$ positions
  // (which are relative to the post-frontmatter text) can be mapped back to the
  // original source shown in the editor. Compare the normalized code (before
  // frontmatter removal) with the text after frontmatter removal to get the
  // frontmatter block length.
  const frontmatterLineOffset =
    normalizedCode.length > frontMatterResult.text.length
      ? (
          normalizedCode
            .substring(0, normalizedCode.length - frontMatterResult.text.length)
            .match(/\n/g) ?? []
        ).length
      : 0;

  return {
    code: {
      raw: rawCode,
      cleaned: cleanedCode,
      withComments,
      frontmatterLineOffset,
    },
    title: frontMatterResult.title,
    config,
  } satisfies DiagramMetadata & { code: DiagramCode };
}
