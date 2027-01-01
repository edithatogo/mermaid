import { EOF } from 'chevrotain';
import type { ParserDefinition } from '../../../diagram-api/types.js';
import { runChevrotainParse } from '../../common/parser/runChevrotainParse.js';
import type { CarepathDb } from '../carepathDb.js';
import { CarepathParseError } from '../carepathTypes.js';
import type { CarepathSourceSpan } from '../carepathTypes.js';
import { createCarepathLexer } from './carepath.lexer.js';
import { CarepathParser } from './carepath.parser.js';
import { createCarepathVisitor } from './carepath.visitor.js';

export interface CarepathParserDefinition extends ParserDefinition {
  parse(source: string): void;
}

function sourceSpan(source: string, offset: number, endOffset: number): CarepathSourceSpan {
  const lines = source.slice(0, offset).split(/\r\n|\r|\n/);
  return {
    line: lines.length,
    column: lines[lines.length - 1].length + 1,
    offset,
    endOffset,
  };
}

export function createCarepathParser(db: CarepathDb, defaultTitle = ''): CarepathParserDefinition {
  const lexer = createCarepathLexer();
  const parser = new CarepathParser();
  const visitor = createCarepathVisitor(parser, defaultTitle);

  return {
    parser: { yy: db },
    parse(source: string): void {
      db.clear();
      try {
        runChevrotainParse(
          {
            diagramType: 'carepath',
            lexer,
            parser,
            entry: () => parser.document(),
            visit: (cst) => db.replaceModel(visitor.visit(cst)),
          },
          source
        );
      } catch (error) {
        if (error instanceof CarepathParseError) {
          throw error;
        }
        const lexicalError = lexer.tokenize(source).errors[0];
        let location: CarepathSourceSpan | undefined;
        if (lexicalError) {
          location = sourceSpan(
            source,
            lexicalError.offset,
            lexicalError.offset + lexicalError.length
          );
        } else {
          const token = parser.errors[0]?.token;
          if (token?.tokenTypeIdx === EOF.tokenTypeIdx) {
            location = sourceSpan(source, source.length, source.length);
          } else if (token && Number.isInteger(token.startOffset) && token.startOffset >= 0) {
            location = sourceSpan(
              source,
              token.startOffset,
              (token.endOffset ?? token.startOffset) + 1
            );
          }
        }
        if (!location) {
          throw error;
        }
        throw new CarepathParseError(
          error instanceof Error ? error.message : 'Invalid carepath input',
          location,
          { cause: error }
        );
      } finally {
        // Release previous tokens/errors without rebuilding the analysed grammar.
        parser.input = [];
      }
    },
  };
}
