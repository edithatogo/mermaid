import { describe, expect, it } from 'vitest';
import { createUsecaseDb } from './usecaseDb.js';
import { createUsecaseParser } from './parser/usecase.chevrotain.js';

const storefront = `usecase-beta
accTitle: Storefront
accDescr: Customer browses products
actor Customer("Customer")
Browse("Browse products")
Customer --> Browse`;

const administration = `usecase-beta
accTitle: Administration
accDescr: Administrator manages the store
actor Admin("Administrator")
Manage("Manage store")
Admin --> Manage`;

describe('production usecase instance isolation', () => {
  it('binds interleaved parsing and accessible metadata to the supplied database', async () => {
    const first = createUsecaseDb();
    const second = createUsecaseDb();
    await Promise.all([
      createUsecaseParser(first).parse(storefront),
      createUsecaseParser(second).parse(administration),
    ]);
    expect([...first.getActors().keys()]).toEqual(['Customer']);
    expect([...second.getActors().keys()]).toEqual(['Admin']);
    expect(first.getAccTitle()).toBe('Storefront');
    expect(second.getAccTitle()).toBe('Administration');
    expect(first.getAccDescription()).toBe('Customer browses products');
    expect(second.getAccDescription()).toBe('Administrator manages the store');
    first.setDiagramTitle('Shop');
    second.setDiagramTitle('Operations');
    second.clear();
    expect(first.getDiagramTitle()).toBe('Shop');
    expect(first.getAccTitle()).toBe('Storefront');
    expect(first.getRelationships()).toHaveLength(1);
    expect(second.snapshot()).toEqual(createUsecaseDb().snapshot());
  });

  it('resets every field without mutating another instance and is reusable', async () => {
    const first = createUsecaseDb();
    const second = createUsecaseDb();
    const firstParser = createUsecaseParser(first);
    await firstParser.parse(storefront);
    await createUsecaseParser(second).parse(administration);
    const secondBefore = second.snapshot();
    first.clear();
    first.clear();
    expect(first.snapshot()).toEqual(createUsecaseDb().snapshot());
    expect(second.snapshot()).toEqual(secondBefore);
    await firstParser.parse(administration);
    expect(first.snapshot()).toEqual(second.snapshot());
  });

  it.each(['usecase-beta\nactor @', 'usecase-beta\nactor A("unterminated'])(
    'reports a real source location and clears partial state for %s',
    async (source) => {
      const db = createUsecaseDb();
      const parser = createUsecaseParser(db);
      await parser.parse(storefront);
      const error = await parser.parse(source).then(
        () => undefined,
        (failure: unknown) => failure
      );
      expect(error).toBeInstanceOf(Error);
      const located = error as Error & { line: number; column: number };
      expect(Number.isSafeInteger(located.line)).toBe(true);
      expect(Number.isSafeInteger(located.column)).toBe(true);
      expect(located.line).toBeGreaterThan(0);
      expect(located.column).toBeGreaterThan(0);
      const lines = source.split(/\r\n|\r|\n/);
      expect(located.line).toBeLessThanOrEqual(lines.length);
      expect(located.column).toBeLessThanOrEqual(lines[located.line - 1].length + 1);
      expect(db.snapshot()).toEqual(createUsecaseDb().snapshot());
    }
  );
});
