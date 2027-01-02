import type * as UsecaseTokensModule from '../parser/usecase.tokens.js';
import type * as UsecaseLexerModule from '../parser/usecase.lexer.js';
import type * as UsecaseGrammarModule from '../parser/usecase.parser.js';
import type * as UsecaseParserModule from '../parser/usecase.chevrotain.js';
import type * as UsecaseDbModule from '../usecaseDb.js';
import { JSDOM } from 'jsdom';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import jsonSchemaPlugin from '../../../../../../.vite/jsonSchemaPlugin.js';

// The standalone gate runs in Node. Supply a real DOM for Mermaid's real DOMPurify
// sanitizer, and use the repository's schema plugin instead of replacing config or DB.
if (globalThis.document === undefined) {
  const dom = new JSDOM('<!doctype html><html><body></body></html>');
  Object.defineProperties(globalThis, {
    window: { value: dom.window, configurable: true },
    document: { value: dom.window.document, configurable: true },
    DOMParser: { value: dom.window.DOMParser, configurable: true },
    HTMLElement: { value: dom.window.HTMLElement, configurable: true },
    SVGElement: { value: dom.window.SVGElement, configurable: true },
  });
}

const root = fileURLToPath(new URL('../../../../../../', import.meta.url));
const server = await createServer({
  root,
  configFile: false,
  plugins: [jsonSchemaPlugin()],
  appType: 'custom',
  logLevel: 'error',
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false, watch: null },
});

const load = async <T>(relative: string): Promise<T> =>
  (await server.ssrLoadModule(fileURLToPath(new URL(relative, import.meta.url)))) as T;

const modules = await (async () => {
  try {
    return await Promise.all([
      load<typeof UsecaseDbModule>('../usecaseDb.ts'),
      load<typeof UsecaseParserModule>('../parser/usecase.chevrotain.ts'),
      load<typeof UsecaseGrammarModule>('../parser/usecase.parser.ts'),
      load<typeof UsecaseLexerModule>('../parser/usecase.lexer.ts'),
      load<typeof UsecaseTokensModule>('../parser/usecase.tokens.ts'),
    ]);
  } finally {
    await server.close();
  }
})();

export const { createUsecaseDb, DEFAULT_USECASE_CONFIG } = modules[0];
export const { createUsecaseParser } = modules[1];
export const { UsecaseParser } = modules[2];
export const { createUsecaseLexer } = modules[3];
export const { usecaseTokens } = modules[4];
