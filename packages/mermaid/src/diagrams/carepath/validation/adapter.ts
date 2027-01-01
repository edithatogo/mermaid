import { JSDOM } from 'jsdom';
import { Console } from 'node:console';
import { fileURLToPath } from 'node:url';
import { createLogger, createServer } from 'vite';
import jsonSchemaPlugin from '../../../../../../.vite/jsonSchemaPlugin.js';
import type {
  GrammarAdapter,
  GrammarDb,
} from '../../../../../../skills/mermaid-diagram-synthesizer/scripts/lib/grammar-contracts.js';
import type * as carepathDbModule from '../carepathDb.js';
import type * as carepathTypesModule from '../carepathTypes.js';
import type * as carepathBindingModule from '../parser/carepath.chevrotain.js';
import type * as carepathLexerModule from '../parser/carepath.lexer.js';
import type * as carepathParserModule from '../parser/carepath.parser.js';
import type * as carepathTokensModule from '../parser/carepath.tokens.js';
import {
  coverageCases,
  invalidCases,
  isolationCases,
  serializeCarepath,
  validCases,
} from './cases.js';

// DOMPurify captures its environment when imported. The standalone Node gates
// supply a real DOM before loading the production source; Vitest already has one.
if (typeof window === 'undefined' || typeof document === 'undefined') {
  const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
  Object.defineProperties(globalThis, {
    window: { value: dom.window, configurable: true, writable: true },
    document: { value: dom.window.document, configurable: true, writable: true },
  });
}

async function loadProduction() {
  const server = await createServer({
    configFile: false,
    envFile: false,
    root: fileURLToPath(new URL('../../../../../../', import.meta.url)),
    plugins: [jsonSchemaPlugin()],
    // The worker's stdout carries JSON. Preserve all Vite diagnostics on stderr.
    customLogger: createLogger('info', {
      console: new Console({ stdout: process.stderr, stderr: process.stderr }),
      allowClearScreen: false,
    }),
    server: { middlewareMode: true, hmr: false, watch: null },
    define: {
      'injected.includeLargeFeatures': 'true',
      'injected.profiling': 'false',
      'import.meta.vitest': 'undefined',
      packageVersion: "'0.0.0'",
    },
  });
  try {
    // The actual schema plugin is required by defaultConfig.ts. Load every
    // production export in this one module graph so error/token classes agree.
    const db = (await server.ssrLoadModule(
      fileURLToPath(new URL('../carepathDb.ts', import.meta.url))
    )) as typeof carepathDbModule;
    const binding = (await server.ssrLoadModule(
      fileURLToPath(new URL('../parser/carepath.chevrotain.ts', import.meta.url))
    )) as typeof carepathBindingModule;
    const lexer = (await server.ssrLoadModule(
      fileURLToPath(new URL('../parser/carepath.lexer.ts', import.meta.url))
    )) as typeof carepathLexerModule;
    const parser = (await server.ssrLoadModule(
      fileURLToPath(new URL('../parser/carepath.parser.ts', import.meta.url))
    )) as typeof carepathParserModule;
    const tokens = (await server.ssrLoadModule(
      fileURLToPath(new URL('../parser/carepath.tokens.ts', import.meta.url))
    )) as typeof carepathTokensModule;
    const types = (await server.ssrLoadModule(
      fileURLToPath(new URL('../carepathTypes.ts', import.meta.url))
    )) as typeof carepathTypesModule;
    return { ...db, ...binding, ...lexer, ...parser, ...tokens, ...types };
  } finally {
    await server.close();
  }
}

const production = await loadProduction();

export const CarepathParseError = production.CarepathParseError;

/** Parser analysis happens once for this database, before the harness times parse(). */
export class ValidationCarepathDb extends production.CarepathDb {
  readonly binding = production.createCarepathParser(this);
}

const adapter: GrammarAdapter = {
  tokens: [...production.carepathTokens],
  createLexer: production.createCarepathLexer,
  createParser: () => new production.CarepathParser(),
  createDb: () => new ValidationCarepathDb(),
  parse(source: string, db: GrammarDb) {
    if (!(db instanceof ValidationCarepathDb)) {
      throw new TypeError('The carepath validation adapter requires its own production database.');
    }
    return db.binding.parse(source);
  },
  validCases,
  serialize: serializeCarepath,
  invalidInputs: invalidCases.map((testCase) => testCase.source),
  isolationCases,
  coverageCases,
};

export default adapter;
