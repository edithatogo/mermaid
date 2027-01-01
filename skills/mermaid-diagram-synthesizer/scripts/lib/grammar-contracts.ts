import type { CstParser, Lexer, TokenType } from 'chevrotain';
import type { Arbitrary } from 'fast-check';

// Production validation adapters reuse this isolated package's locked generator.
export * as fc from 'fast-check';

export type JsonValue =
  | null
  | boolean
  | number
  | string
  | JsonValue[]
  | { [key: string]: JsonValue };

export interface GrammarDb {
  clear(): void;
  snapshot(): JsonValue;
}

export interface GrammarCase {
  source: string;
  expected: JsonValue;
}

export const requiredGrammarFeatures = [
  'unicode',
  'emoji',
  'escaped-quotes',
  'crlf',
  'comments',
  'accTitle',
  'accDescr',
] as const;

export type GrammarFeature = (typeof requiredGrammarFeatures)[number];

export interface GrammarAdapter {
  /** Ordered token vocabulary used by the actual diagram parser. */
  tokens: TokenType[];
  createLexer(): Lexer;
  /** Construct a fresh parser whose constructor calls performSelfAnalysis once. */
  createParser(): CstParser;
  createDb(): GrammarDb;
  /** Invoke the production entry point against the supplied database instance. */
  parse(source: string, db: GrammarDb): void | Promise<void>;
  /** Expected snapshots must come from the generator's model, not from parsing source. */
  validCases: Arbitrary<GrammarCase>;
  serialize(snapshot: JsonValue): string;
  /** Include at least one lexical error and one syntactic error. */
  invalidInputs: string[];
  isolationCases: GrammarCase[];
  coverageCases: (GrammarCase & { feature: GrammarFeature })[];
}

export interface GrammarManifest {
  schemaVersion: 1;
  diagramId: string;
  grammar: {
    adapter: string;
    cases?: number;
    maxParseMs?: number;
    timeoutMs?: number;
  };
}

export type GrammarOperation = 'grammar' | 'fuzz' | 'isolation';
