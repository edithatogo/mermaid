import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import jsonSchemaPlugin from '../../../../../../.vite/jsonSchemaPlugin.js';
import jison from '../../../../../../.vite/jisonPlugin.js';

// Keep the production DOM/schema environment. Source types have separate gates.
export default defineConfig({
  root: fileURLToPath(new URL('../../../../../../', import.meta.url)),
  plugins: [jsonSchemaPlugin(), jison()],
  test: {
    name: 'carepath-grammar',
    include: ['packages/mermaid/src/diagrams/carepath/**/*.spec.ts'],
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./packages/mermaid/src/tests/setup.ts'],
    clearMocks: true,
    maxWorkers: 1,
    fileParallelism: false,
    allowOnly: false,
    passWithNoTests: false,
  },
  define: {
    'injected.includeLargeFeatures': 'true',
    'injected.profiling': 'false',
    'import.meta.vitest': 'undefined',
    packageVersion: "'0.0.0'",
  },
});
