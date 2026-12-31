import adapter from './adapter.js';
import type { GrammarAdapter } from '../../../scripts/lib/grammar-contracts.js';

const messageOnly: GrammarAdapter = {
  ...adapter,
  async parse(source, db) {
    try {
      await adapter.parse(source, db);
    } catch (error) {
      const located = error as { line?: number; column?: number };
      throw new Error(
        `Parser rejected input at line ${located.line ?? 1}, column ${located.column ?? 1}`
      );
    }
  },
};

export default messageOnly;
