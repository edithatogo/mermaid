import { describe, expect, it } from 'vitest';
import { Diagram } from '../../Diagram.js';
import { addDiagrams } from '../../diagram-api/diagram-orchestration.js';
import {
  getAccTitle as getCommonAccTitle,
  setAccTitle as setCommonAccTitle,
  clear as clearCommon,
} from '../common/commonDb.js';
import { createUsecaseDb } from './usecaseDb.js';
import { createDiagramDefinition } from './usecaseDiagram.js';
import { createUsecaseParser } from './parser/usecase.chevrotain.js';
import type { UsecaseParserDefinition } from './parser/usecase.chevrotain.js';
import type { UsecaseDB } from './usecaseTypes.js';

addDiagrams();

describe('atomic production usecase factory', () => {
  it('owns a distinct DB, recognizer and CST visitor in every definition', async () => {
    const first = createDiagramDefinition({ title: 'First diagram' });
    const second = createDiagramDefinition({ title: 'Second diagram' });
    expect(first.db).not.toBe(second.db);
    expect(first.parser).not.toBe(second.parser);
    expect((first.parser as UsecaseParserDefinition).cstParser).not.toBe(
      (second.parser as UsecaseParserDefinition).cstParser
    );
    expect((first.parser as UsecaseParserDefinition).visitor).not.toBe(
      (second.parser as UsecaseParserDefinition).visitor
    );
    await Promise.all([
      first.parser.parse('usecase-beta\nactor First\nFirst --> One'),
      second.parser.parse('usecase-beta\nactor Second\nSecond --> Two'),
    ]);
    expect([...(first.db as UsecaseDB).getActors().keys()]).toEqual(['First']);
    expect([...(second.db as UsecaseDB).getActors().keys()]).toEqual(['Second']);
    expect(first.db.getDiagramTitle?.()).toBe('First diagram');
    expect(second.db.getDiagramTitle?.()).toBe('Second diagram');
  });

  it('uses the native Diagram factory and retains frontmatter title independently', async () => {
    const [first, second] = await Promise.all([
      Diagram.fromText('usecase-beta\naccTitle: First accessible title\nactor First', {
        title: 'First title',
      }),
      Diagram.fromText('usecase-beta\naccTitle: Second accessible title\nactor Second', {
        title: 'Second title',
      }),
    ]);
    expect(first.db).not.toBe(second.db);
    second.db.clear?.();
    expect(first.db.getDiagramTitle?.()).toBe('First title');
    expect(first.db.getAccTitle?.()).toBe('First accessible title');
    expect([...(first.db as UsecaseDB).getActors().keys()]).toEqual(['First']);
  });

  it('preserves the documented literal backslash and entity-code label semantics', async () => {
    const db = createUsecaseDb();
    await createUsecaseParser(db).parse(String.raw`usecase-beta
Literal("First\nSecond\\Path")
Encoded("Show #quot;quoted#quot; text")`);
    expect(db.getUseCase('Literal')?.label).toBe(String.raw`First\nSecond\\Path`);
    expect(db.getUseCase('Encoded')?.label).toBe('Show #quot;quoted#quot; text');
    const diagram = await Diagram.fromText('usecase-beta\nEncoded("Show #quot;quoted#quot; text")');
    expect(diagram.db.literalText).not.toBe(true);
    expect((diagram.db as UsecaseDB).getUseCase('Encoded')?.label).toContain('ﬂ°quot¶ß');
  });

  it('stores metadata without aliasing the module-scoped common DB', async () => {
    setCommonAccTitle('Unrelated diagram');
    const db = createUsecaseDb();
    try {
      await createUsecaseParser(db).parse(
        'usecase-beta\naccTitle: Usecase title\naccDescr: Usecase description\nA'
      );
      expect(db.getAccTitle()).toBe('Usecase title');
      expect(getCommonAccTitle()).toBe('Unrelated diagram');
      clearCommon();
      expect(db.getAccTitle()).toBe('Usecase title');
      expect(db.getAccDescription()).toBe('Usecase description');
      db.clear();
      expect(db.snapshot()).toEqual(createUsecaseDb().snapshot());
    } finally {
      clearCommon();
    }
  });

  it('retains prototype-like identifiers and JSON keys as detached inert data', async () => {
    const db = createUsecaseDb();
    await createUsecaseParser(db).parse(
      'usecase-beta\nactor __proto__\nconstructor("Constructor action")\n__proto__ --> constructor\njson Payload@{"__proto__":{"owned":true},"constructor":"literal","toString":1}'
    );
    const snapshot = db.snapshot();
    expect(snapshot.actors.map(({ id }) => id)).toEqual(['__proto__']);
    expect(Object.hasOwn(snapshot.ast!.nodes, '__proto__')).toBe(true);
    expect(Object.hasOwn(snapshot.jsonNodes[0].value, '__proto__')).toBe(true);
    expect(snapshot.jsonNodes[0].value['__proto__']).toEqual({ owned: true });
    expect(Object.prototype).not.toHaveProperty('owned');
    snapshot.actors[0].label = 'detached';
    expect(db.getActor('__proto__')?.label).toBe('__proto__');
    expect(JSON.parse(JSON.stringify(db.snapshot()))).toEqual(db.snapshot());
  });

  it('resets a committed configuration and keeps returned configuration detached', () => {
    const db = createUsecaseDb();
    const baseline = db.snapshot();
    const model = db.createModel();
    model.config.nodeSpacing = 123;
    db.commit(model);
    expect(db.getConfig().nodeSpacing).toBe(123);
    const detached = db.getConfig();
    detached.nodeSpacing = 456;
    expect(db.getConfig().nodeSpacing).toBe(123);
    db.clear();
    expect(db.snapshot()).toEqual(baseline);
  });

  it('resets collections, counters, configuration, metadata, source AST and frontmatter offset', async () => {
    const db = createUsecaseDb();
    const parser = createUsecaseParser(db);
    await parser.parse(
      'usecase-beta\ndirection RL\naccTitle: Full state\naccDescr: Reset example\nclassDef emph fill:red\nsystemBoundary Box\nactor A:::emph\nB[Rectangle]\nend\nA explicit@--> B\nexplicit@{animation:fast}\nA --> B\nnote for B "Note"\njson Payload@{"nested":{"value":1}}\nstyle Box stroke:blue'
    );
    db.setDiagramTitle('Title');
    db.setFrontmatterLineOffset(7);
    const populated = db.snapshot();
    expect(populated.relationshipCounter).toBe(1);
    expect(populated.noteCounter).toBe(1);
    expect(populated.symbols.length).toBeGreaterThan(0);
    expect(populated.ast).not.toBeNull();
    db.clear();
    db.clear();
    expect(db.snapshot()).toEqual(createUsecaseDb().snapshot());
    expect(db.getAST()).toBeUndefined();
    await parser.parse('usecase-beta\nA --> B');
    expect(db.getRelationships().map(({ id }) => id)).toEqual(['edge-0']);
    expect(db.snapshot().frontmatterLineOffset).toBe(0);
  });

  it.each([
    ['usecase-beta\r\nactor', 2, 6],
    ['usecase-beta\n%% comment\nactor @', 3, 7],
    ['usecase-beta\nactor "unterminated', 2, 7],
    ['usecase-beta\nactor A\nA ..> : include B', 3, 3],
  ])('reports exact structured locations for %s', async (source, line, column) => {
    const db = createUsecaseDb();
    const parser = createUsecaseParser(db);
    const failure = await parser.parse(source).then(
      () => undefined,
      (error: unknown) => error
    );
    expect(failure).toMatchObject({ line, column });
    expect(db.snapshot()).toEqual(createUsecaseDb().snapshot());
  });
});
