import { Lexer } from 'chevrotain';
import { carepathTokens } from './carepath.tokens.js';

export function createCarepathLexer(): Lexer {
  return new Lexer(carepathTokens, { positionTracking: 'full' });
}
