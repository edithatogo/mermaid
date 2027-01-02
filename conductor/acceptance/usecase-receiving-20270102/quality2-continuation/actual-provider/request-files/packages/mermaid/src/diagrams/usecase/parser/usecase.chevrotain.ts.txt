import type { DiagramMetadata, ParserDefinition } from '../../../diagram-api/types.js';
import { runChevrotainParse } from '../../common/parser/runChevrotainParse.js';
import type { UsecaseDB } from '../usecaseTypes.js';
import { createUsecaseLexer } from './usecase.lexer.js';
import { UsecaseParser } from './usecase.parser.js';
import { createUsecaseVisitor } from './usecase.visitor.js';
import { sourceLocation, UsecaseParseError } from './usecase.errors.js';

export interface UsecaseParserDefinition extends ParserDefinition {
  parse: (input: string) => Promise<void>;
  readonly cstParser: UsecaseParser;
  readonly visitor: ReturnType<typeof createUsecaseVisitor>;
}

/** Each production binding owns its parser input, CST visitor, builder and target DB. */
export const createUsecaseParser = (
  db: UsecaseDB,
  metadata: Pick<DiagramMetadata, 'title'> = {}
): UsecaseParserDefinition => {
  const lexer = createUsecaseLexer();
  const cstParser = new UsecaseParser();
  const visitor = createUsecaseVisitor(db, cstParser);
  const title = metadata.title ?? '';

  return {
    cstParser,
    visitor,
    // eslint-disable-next-line @typescript-eslint/require-await -- normalizes synchronous failures into rejected promises
    parse: async (input: string): Promise<void> => {
      const frontmatterLineOffset = db.getFrontmatterLineOffset();
      db.clear();
      cstParser.input = [];
      try {
        runChevrotainParse(
          {
            diagramType: 'usecase',
            lexer,
            parser: cstParser,
            entry: () => cstParser.start(),
            visit: (cst) => visitor.build(cst, input),
          },
          input
        );
        db.setDiagramTitle(title);
        db.setFrontmatterLineOffset(frontmatterLineOffset);
      } catch (error) {
        db.clear();
        const message = error instanceof Error ? error.message : String(error);
        const parseError = cstParser.errors[0];
        if (parseError) {
          const token = parseError.token;
          const start = token.startOffset;
          const end =
            Number.isSafeInteger(token.endOffset) && token.endOffset! >= 0
              ? token.endOffset! + 1
              : start;
          const location = sourceLocation(input, start, end);
          throw new UsecaseParseError(
            `${message} at line ${location.line + frontmatterLineOffset}, column ${location.column} [${location.start},${location.end})`,
            { ...location, line: location.line + frontmatterLineOffset }
          );
        }
        // The shared helper exposes lexical positions in its message. Re-read the actual
        // lexer diagnostic only on this failure path instead of treating message text as
        // structured evidence or adding a second lex pass to successful parsing.
        const lexicalError = lexer.tokenize(input).errors[0];
        if (lexicalError) {
          const location = sourceLocation(
            input,
            lexicalError.offset,
            lexicalError.offset + lexicalError.length
          );
          throw new UsecaseParseError(message, {
            ...location,
            line: location.line + frontmatterLineOffset,
          });
        }
        if (error instanceof UsecaseParseError) {
          if (frontmatterLineOffset === 0) {
            throw error;
          }
          throw new UsecaseParseError(message, {
            ...error,
            line: error.line + frontmatterLineOffset,
          });
        }
        // The ordered JSON reader already provides precise diagram-relative positions.
        if (
          error instanceof Error &&
          'line' in error &&
          'column' in error &&
          typeof error.line === 'number' &&
          Number.isSafeInteger(error.line) &&
          error.line > 0 &&
          typeof error.column === 'number' &&
          Number.isSafeInteger(error.column) &&
          error.column > 0
        ) {
          const lines = input.split(/\r\n|\r|\n/);
          let offset = 0;
          for (let index = 1; index < error.line; index++) {
            const end = offset + lines[index - 1].length;
            offset = end + (input.startsWith('\r\n', end) ? 2 : 1);
          }
          const location = sourceLocation(input, offset + error.column - 1);
          throw new UsecaseParseError(message, {
            ...location,
            line: location.line + frontmatterLineOffset,
          });
        }
        throw error;
      } finally {
        visitor.reset();
        cstParser.input = [];
      }
    },
  };
};
