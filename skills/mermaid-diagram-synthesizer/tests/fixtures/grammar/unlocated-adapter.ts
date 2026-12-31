import adapter from './adapter.js';
import type { GrammarDb } from '../../../scripts/lib/grammar-contracts.js';
export default {
  ...adapter,
  parse: async (source: string, db: GrammarDb): Promise<void> => {
    try {
      await adapter.parse(source, db);
    } catch {
      throw new Error('Invalid syntax without a location.');
    }
  },
};
