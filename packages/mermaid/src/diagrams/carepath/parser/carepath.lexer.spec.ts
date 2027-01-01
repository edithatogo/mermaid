import { tokenMatcher } from 'chevrotain';
import { describe, expect, it } from 'vitest';
import { createCarepathLexer } from './carepath.lexer.js';
import { carepathTokens, Identifier } from './carepath.tokens.js';

const lexer = createCarepathLexer();

function tokenImages(source: string): [string, string][] {
  const result = lexer.tokenize(source);
  expect(result.errors, source).toEqual([]);
  return result.tokens.map((token) => [token.tokenType.name, token.image]);
}

describe('carepath v0 production lexer', () => {
  it('keeps exact keywords distinct from longer and case-sensitive identifiers', () => {
    expect(tokenImages('carepath-beta carepath carepath2 step stepper Step _step A12')).toEqual([
      ['CarepathHeader', 'carepath-beta'],
      ['Identifier', 'carepath'],
      ['Identifier', 'carepath2'],
      ['StepKeyword', 'step'],
      ['Identifier', 'stepper'],
      ['Identifier', 'Step'],
      ['Identifier', '_step'],
      ['Identifier', 'A12'],
    ]);
  });

  it('allows bare carepath and step wherever the parser expects an identifier', () => {
    const result = lexer.tokenize('carepath step alpha');
    expect(result.errors).toEqual([]);
    expect(result.tokens.every((token) => tokenMatcher(token, Identifier))).toBe(true);
  });

  it('keeps the hyphenated beta header outside the identifier category', () => {
    const result = lexer.tokenize('carepath-beta');
    expect(result.errors).toEqual([]);
    expect(result.tokens).toHaveLength(1);
    expect(tokenMatcher(result.tokens[0], Identifier)).toBe(false);
  });

  it('recognizes the complete transition and metadata markers', () => {
    expect(tokenImages('--> title: accTitle: accDescr: title accTitle accDescr')).toEqual([
      ['Arrow', '-->'],
      ['TitleKeyword', 'title:'],
      ['AccTitleKeyword', 'accTitle:'],
      ['AccDescrKeyword', 'accDescr:'],
      ['Identifier', 'title'],
      ['Identifier', 'accTitle'],
      ['Identifier', 'accDescr'],
    ]);
  });

  it('preserves quoted Unicode, emoji and every JSON escape as one string token', () => {
    const values = [
      'Café 漢字 😀',
      'A "quoted" label',
      '\\ slash / tab\t line\n return\r backspace\b formfeed\f',
      '',
    ];
    for (const value of values) {
      const source = JSON.stringify(value);
      expect(tokenImages(source)).toEqual([['StringLiteral', source]]);
    }
    expect(tokenImages('"\\u0041\\u00e9\\ud83d\\ude00"')).toEqual([
      ['StringLiteral', '"\\u0041\\u00e9\\ud83d\\ude00"'],
    ]);
  });

  it('skips comments while retaining quoted percent pairs and physical newlines', () => {
    expect(tokenImages('  %% leading\nstep alpha "%% label" %% trailing\n')).toEqual([
      ['Newline', '\n'],
      ['StepKeyword', 'step'],
      ['Identifier', 'alpha'],
      ['StringLiteral', '"%% label"'],
      ['Newline', '\n'],
    ]);
  });

  it.each([
    ['LF', '\n'],
    ['CRLF', '\r\n'],
    ['CR', '\r'],
  ])('tracks source locations for %s line endings', (_name, newline) => {
    const source = `carepath-beta${newline}  step alpha "A"${newline}`;
    const result = lexer.tokenize(source);
    expect(result.errors).toEqual([]);
    expect(result.tokens.filter((token) => token.tokenType.name === 'Newline')).toHaveLength(2);
    expect(result.tokens.find((token) => token.image === 'alpha')).toMatchObject({
      startLine: 2,
      startColumn: 8,
      startOffset: 'carepath-beta'.length + newline.length + 7,
      endOffset: 'carepath-beta'.length + newline.length + 11,
    });
  });

  it.each([
    ['unclosed string', '"unfinished'],
    ['unknown escape', '"\\q"'],
    ['short Unicode escape', '"\\u123"'],
    ['nonhex Unicode escape', '"\\u12xz"'],
    ['raw newline', '"first\nsecond"'],
    ['raw tab', '"first\tsecond"'],
    ['raw control character', '"first\u0000second"'],
    ['single quotes', "'label'"],
    ['digit-leading identifier', '1alpha'],
    ['unsupported punctuation', '@'],
  ])('reports lexical errors for %s', (_name, source) => {
    expect(lexer.tokenize(source).errors.length).toBeGreaterThan(0);
  });

  it('provides a unique, fully validated production token vocabulary', () => {
    expect(new Set(carepathTokens.map((token) => token.name)).size).toBe(carepathTokens.length);
    expect(createCarepathLexer()).not.toBe(lexer);
  });
});
