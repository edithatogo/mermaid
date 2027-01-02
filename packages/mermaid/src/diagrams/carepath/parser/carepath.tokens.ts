import { createToken, Lexer } from 'chevrotain';
import type { TokenType } from 'chevrotain';

export const WhiteSpace = createToken({
  name: 'WhiteSpace',
  pattern: /[\t ]+/,
  group: Lexer.SKIPPED,
});

export const Comment = createToken({
  name: 'Comment',
  pattern: /%%[^\n\r]*/,
  group: Lexer.SKIPPED,
});

export const Newline = createToken({
  name: 'Newline',
  pattern: /\r\n|\r|\n/,
  line_breaks: true,
});

export const Identifier = createToken({
  name: 'Identifier',
  pattern: /[A-Z_a-z]\w*/,
});

// The public beta header contains a hyphen, so it is never an identifier.
export const BetaHeader = createToken({
  name: 'BetaHeader',
  pattern: /carepath-beta/,
});

// Keywords also match the Identifier category in declaration and edge positions.
// longer_alt prevents a keyword prefix from splitting identifiers such as stepper.
export const CarepathHeader = createToken({
  name: 'CarepathHeader',
  pattern: /carepath/,
  longer_alt: Identifier,
  categories: [Identifier],
});

export const StepKeyword = createToken({
  name: 'StepKeyword',
  pattern: /step/,
  longer_alt: Identifier,
  categories: [Identifier],
});

export const TitleKeyword = createToken({ name: 'TitleKeyword', pattern: /title:/ });
export const AccTitleKeyword = createToken({ name: 'AccTitleKeyword', pattern: /accTitle:/ });
export const AccDescrKeyword = createToken({ name: 'AccDescrKeyword', pattern: /accDescr:/ });
export const Arrow = createToken({ name: 'Arrow', pattern: /-->/ });

export const StringLiteral = createToken({
  name: 'StringLiteral',
  // JSON string units exclude raw controls, quotes and backslashes. An escape
  // consumes its backslash and complete JSON escape, so alternatives do not overlap.
  pattern: /"(?:[ !\u0023-\u005b\u005d-\uffff]|\\(?:["/\\bfnrt]|u[\dA-Fa-f]{4}))*"/,
});

export const carepathTokens: TokenType[] = [
  WhiteSpace,
  Comment,
  Newline,
  BetaHeader,
  CarepathHeader,
  StepKeyword,
  TitleKeyword,
  AccTitleKeyword,
  AccDescrKeyword,
  Arrow,
  StringLiteral,
  Identifier,
];
