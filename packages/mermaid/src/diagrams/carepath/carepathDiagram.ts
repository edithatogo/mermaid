import type { DiagramDefinition, DiagramMetadata } from '../../diagram-api/types.js';
import { CarepathDb } from './carepathDb.js';
import { createCarepathParser } from './parser/carepath.chevrotain.js';
import { renderer } from './carepathRenderer.js';
import styles from './styles.js';
import { preprocessCarepath } from './carepathPreprocess.js';

export const id = 'carepath';
export { preprocessCarepath as prep };

export function createCarepathDiagram(
  metadata: Pick<DiagramMetadata, 'title'> = {}
): DiagramDefinition {
  const db = new CarepathDb();
  return {
    db,
    parser: createCarepathParser(db, metadata.title),
    renderer,
    styles,
    prep: preprocessCarepath,
  };
}

export const diagram: DiagramDefinition = Object.assign(createCarepathDiagram(), {
  factory: createCarepathDiagram,
});
