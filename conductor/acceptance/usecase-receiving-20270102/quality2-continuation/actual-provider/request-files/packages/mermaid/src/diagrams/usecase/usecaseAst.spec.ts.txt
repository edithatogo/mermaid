import { describe, expect, it } from 'vitest';
import { buildUsecaseGraphAST as legacyPublisher } from './usecaseAst.js';
import { buildUsecaseGraphAST as parserPublisher } from './parser/usecaseAst.js';
import { createUsecaseDb } from './usecaseDb.js';
import { createUsecaseParser } from './parser/usecase.chevrotain.js';

describe('usecase AST compatibility entry point', () => {
  it('exports the one canonical publisher and preserves prototype-like identifiers as own keys', async () => {
    expect(legacyPublisher).toBe(parserPublisher);
    const db = createUsecaseDb();
    const source =
      'usecase-beta\nactor __proto__("External actor")\nconstructor("Create account")\n__proto__ --> constructor';
    await createUsecaseParser(db).parse(source);
    const graph = legacyPublisher(db, source, [0, 12], []);
    expect(Object.getPrototypeOf(graph.nodes)).toBe(null);
    expect(Object.keys(graph.nodes)).toEqual(['__proto__', 'constructor']);
    expect(graph.nodes.__proto__).toMatchObject({ label: 'External actor', shape: 'actor' });
    expect(graph.nodes.constructor).toMatchObject({ label: 'Create account', shape: 'ellipse' });
    expect(graph.edges).toMatchObject([{ source: '__proto__', target: 'constructor' }]);
    db.clear();
    expect(Object.keys(graph.nodes)).toEqual(['__proto__', 'constructor']);
    expect(graph.edges).toHaveLength(1);
  });
});
