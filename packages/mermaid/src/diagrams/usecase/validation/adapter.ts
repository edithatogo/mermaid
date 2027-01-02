import type {
  GrammarAdapter,
  GrammarDb,
  JsonValue,
} from '../../../../../../skills/mermaid-diagram-synthesizer/scripts/lib/grammar-contracts.js';
import {
  createUsecaseDb,
  createUsecaseParser,
  createUsecaseLexer,
  UsecaseParser,
  usecaseTokens,
} from './runtime.js';
import { coverageCases, invalidInputs, isolationCases, validCases } from './cases.js';
import { serializeUsecase } from './serialize.js';

class ValidationDatabase implements GrammarDb {
  readonly db = createUsecaseDb();
  readonly parser = createUsecaseParser(this.db);

  clear(): void {
    this.db.clear();
  }
  snapshot(): JsonValue {
    return this.db.snapshot() as unknown as JsonValue;
  }
}

const adapter: GrammarAdapter = {
  tokens: usecaseTokens,
  createLexer: createUsecaseLexer,
  createParser: () => new UsecaseParser(),
  createDb: () => new ValidationDatabase(),
  parse: (source, db) => {
    if (!(db instanceof ValidationDatabase)) {
      throw new Error('Usecase validation requires the supplied production database binding');
    }
    return db.parser.parse(source);
  },
  validCases,
  serialize: serializeUsecase,
  invalidInputs,
  isolationCases,
  coverageCases,
};

export default adapter;
