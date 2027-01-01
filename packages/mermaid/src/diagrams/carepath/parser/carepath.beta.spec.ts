import { tokenMatcher } from 'chevrotain';
import { describe, expect, it } from 'vitest';
import { CarepathDb } from '../carepathDb.js';
import { CarepathParseError } from '../carepathTypes.js';
import { createCarepathParser } from './carepath.chevrotain.js';
import { createCarepathLexer } from './carepath.lexer.js';
import { Identifier } from './carepath.tokens.js';

const empty = { nodes: [], edges: [], title: '', accTitle: '', accDescr: '' };

describe('Carepath beta header compatibility', () => {
  it('tokenizes the public header separately without making it an identifier', () => {
    const result = createCarepathLexer().tokenize('carepath-beta');
    expect(result.errors).toEqual([]);
    expect(result.tokens.map(({ image, tokenType }) => [tokenType.name, image])).toEqual([
      ['BetaHeader', 'carepath-beta'],
    ]);
    expect(tokenMatcher(result.tokens[0], Identifier)).toBe(false);
  });

  it.each(['carepath', 'carepath-beta'])(
    'preserves the internal graph model, keyword identifiers and literal labels with %s',
    (header) => {
      const db = new CarepathDb();
      const parser = createCarepathParser(db, 'Default title');
      parser.parse(
        [
          header,
          'title: "Supplied title"',
          'accTitle: "Accessible title"',
          'accDescr: "Two supplied steps connect in both directions."',
          `step carepath ${JSON.stringify('Literal %%{wrap}%% ¶ß')}`,
          `step step ${JSON.stringify('Quoted "text" 東京')}`,
          'carepath --> step "Next"',
          'step --> carepath "Return"',
        ].join('\n')
      );
      expect(db.snapshot()).toEqual({
        nodes: [
          { id: 'carepath', label: 'Literal %%{wrap}%% ¶ß' },
          { id: 'step', label: 'Quoted "text" 東京' },
        ],
        edges: [
          { source: 'carepath', target: 'step', label: 'Next' },
          { source: 'step', target: 'carepath', label: 'Return' },
        ],
        title: 'Supplied title',
        accTitle: 'Accessible title',
        accDescr: 'Two supplied steps connect in both directions.',
      });
    }
  );

  it.each(['\n', '\r\n', '\r'])(
    'accepts leading and adjacent comments around the beta header with %j',
    (newline) => {
      const db = new CarepathDb();
      createCarepathParser(db).parse(` \t%% leading${newline} \tcarepath-beta%% trailing`);
      expect(db.snapshot()).toEqual(empty);
    }
  );

  it.each([
    'carepath-beta2',
    'carepath-betax',
    'carepath-beta_extra',
    'carepath-beta:',
    'Carepath-beta',
    'carepath-beta step a "A"',
    'carepath-beta\ncarepath-beta',
  ])('rejects a malformed or repeated public header: %s', (source) => {
    const db = new CarepathDb();
    expect(() => createCarepathParser(db).parse(source)).toThrow(CarepathParseError);
    expect(db.snapshot()).toEqual(empty);
  });

  it.each(['carepath', 'carepath-beta'])(
    'rejects carepath-beta in every identifier position under %s',
    (header) => {
      const db = new CarepathDb();
      const parser = createCarepathParser(db);
      for (const statement of [
        'step carepath-beta "Invalid identifier"',
        'carepath-beta --> a "Invalid source"',
        'a --> carepath-beta "Invalid target"',
      ]) {
        parser.parse('carepath\nstep previous "Previous"');
        expect(() => parser.parse(`${header}\nstep a "A"\n${statement}`)).toThrow(
          CarepathParseError
        );
        expect(db.snapshot()).toEqual(empty);
      }
    }
  );

  it('reuses one binding across both headers without retaining inline metadata', () => {
    const db = new CarepathDb();
    const parser = createCarepathParser(db, 'Document default');
    parser.parse('carepath\ntitle: "Inline"\nstep a "First"');
    parser.parse('carepath-beta\nstep b "Second"');
    expect(db.snapshot()).toEqual({
      ...empty,
      nodes: [{ id: 'b', label: 'Second' }],
      title: 'Document default',
    });
    parser.parse('carepath');
    expect(db.snapshot()).toEqual({ ...empty, title: 'Document default' });
  });
});
