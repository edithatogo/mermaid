import type { DiagramDefinition, DiagramMetadata } from '../../diagram-api/types.js';
import { createUsecaseParser } from './parser/usecase.chevrotain.js';
import { createUsecaseDb } from './usecaseDb.js';
import { renderer } from './usecaseRenderer.js';
import styles from './styles.js';

export const createDiagramDefinition = (
  metadata: Pick<DiagramMetadata, 'title'> = {}
): DiagramDefinition => {
  const db = createUsecaseDb();
  const parser = createUsecaseParser(db, metadata);
  return { db, parser, renderer, styles, factory: createDiagramDefinition };
};

export const diagram: DiagramDefinition = createDiagramDefinition();
