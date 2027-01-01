import { CarepathParseError } from '../carepathTypes.js';
import type { CarepathModel, CarepathStatement } from '../carepathTypes.js';

export function buildCarepathModel(
  statements: readonly CarepathStatement[],
  defaultTitle = ''
): CarepathModel {
  const model: CarepathModel = {
    nodes: [],
    edges: [],
    title: defaultTitle,
    accTitle: '',
    accDescr: '',
  };
  const identifiers = new Set<string>();
  const metadata = new Set<string>();
  const edges: Extract<CarepathStatement, { kind: 'edge' }>[] = [];

  for (const statement of statements) {
    if (statement.kind === 'step') {
      if (identifiers.has(statement.id)) {
        throw new CarepathParseError(`Duplicate step '${statement.id}'.`, statement.location);
      }
      identifiers.add(statement.id);
      model.nodes.push({ id: statement.id, label: statement.label });
    } else if (statement.kind === 'edge') {
      edges.push(statement);
    } else {
      if (metadata.has(statement.kind)) {
        throw new CarepathParseError(`Duplicate metadata '${statement.kind}'.`, statement.location);
      }
      metadata.add(statement.kind);
      model[statement.kind] = statement.value;
    }
  }

  // Resolve only after collecting all declarations, preserving forward references
  // and the independent declaration order of the node and edge collections.
  for (const edge of edges) {
    if (!identifiers.has(edge.source)) {
      throw new CarepathParseError(`Undeclared step '${edge.source}'.`, edge.location);
    }
    if (!identifiers.has(edge.target)) {
      throw new CarepathParseError(`Undeclared step '${edge.target}'.`, edge.targetLocation);
    }
    model.edges.push({ source: edge.source, target: edge.target, label: edge.label });
  }

  return model;
}
