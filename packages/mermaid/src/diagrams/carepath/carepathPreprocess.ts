import { directiveRegex } from '../../diagram-api/regexes.js';
import type { DiagramPreprocessor } from '../../diagram-api/types.js';
import { StringLiteral } from './parser/carepath.tokens.js';

// Match a complete JSON string before looking for Mermaid directives. A directive
// within that token is literal label data; a directive outside it keeps Mermaid's
// existing configuration extraction, sanitization and merge behavior.
const stringsAndDirectives = new RegExp(
  `${(StringLiteral.PATTERN as RegExp).source}|${directiveRegex.source}`,
  directiveRegex.flags
);

export const preprocessCarepath: DiagramPreprocessor = (code, preprocess) =>
  preprocess(
    code,
    (text) => text.replace(/\r\n?/g, '\n'),
    (text, processDirectives) => {
      const directiveSource = text.replace(stringsAndDirectives, (token) =>
        token.startsWith('"') ? '""' : token
      );
      return {
        directive: processDirectives(directiveSource).directive,
        text: text.replace(stringsAndDirectives, (token) => (token.startsWith('"') ? token : '')),
      };
    }
  );
