import { Lexer } from 'chevrotain';
import { usecaseTokens } from './usecase.tokens.js';

/** Ordered production vocabulary with validation and complete source positions enabled. */
export const createUsecaseLexer = (): Lexer =>
  new Lexer(usecaseTokens, { positionTracking: 'full' });

// Lexers hold no model, parser input or visitor state; retained for lexical API compatibility.
export const usecaseLexer = createUsecaseLexer();
