import type { DiagramDefinition, ParserDefinition } from '../../diagram-api/types.js';
import { CarepathDb } from './carepathDb.js';
import { renderer } from './carepathRenderer.js';
import { createCarepathParser } from './parser/carepath.chevrotain.js';
import styles from './styles.js';

/** A coherent, independent binding for callers that own a diagram definition. */
export const createDiagramDefinition = (): DiagramDefinition => {
  const db = new CarepathDb();
  return { db, parser: createCarepathParser(db), renderer, styles };
};

/**
 * Mermaid retains one registered definition, but reads its db and parser for
 * every Diagram.fromText call. Each parser owns its yy context; the native
 * lifecycle supplies that call's DB before parse. Binding lazily avoids shared
 * pending state and does not depend on which property was read first.
 */
const createLifecycleParser = (): ParserDefinition => {
  const context = { yy: new CarepathDb() };
  let binding: ReturnType<typeof createCarepathParser> | undefined;
  return {
    parser: context,
    parse(text) {
      if (binding?.parser?.yy !== context.yy) {
        binding = createCarepathParser(context.yy);
      }
      return binding.parse(text);
    },
  };
};

export const diagram: DiagramDefinition = {
  get db() {
    return new CarepathDb();
  },
  get parser() {
    return createLifecycleParser();
  },
  renderer,
  styles,
};
