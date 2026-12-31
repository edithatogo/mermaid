import adapter from './adapter.js';
import type { GrammarDb, JsonValue } from '../../../scripts/lib/grammar-contracts.js';
let sharedTitle = '';
class LeakingDb implements GrammarDb {
  model: Record<string, JsonValue> = { nodes: [], accDescr: '', title: '' };
  clear(): void {
    this.model = { nodes: [], accDescr: '', title: '' };
    sharedTitle = '';
  }
  snapshot(): JsonValue {
    return { ...this.model, accTitle: sharedTitle };
  }
}
export default {
  ...adapter,
  createDb: () => new LeakingDb(),
  parse: async (source: string, db: GrammarDb): Promise<void> => {
    if (!(db instanceof LeakingDb)) throw new Error('LeakingDb required.');
    const actual = adapter.createDb();
    await adapter.parse(source, actual);
    const model = actual.snapshot() as Record<string, JsonValue>;
    sharedTitle = model.accTitle as string;
    db.model = {
      nodes: model.nodes as JsonValue,
      accDescr: model.accDescr as JsonValue,
      title: model.title as JsonValue,
    };
  },
};
