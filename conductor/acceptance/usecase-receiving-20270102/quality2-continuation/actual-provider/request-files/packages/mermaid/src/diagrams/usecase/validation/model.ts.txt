import type {
  Actor,
  ClassDef,
  Direction,
  GraphEdge,
  GraphGroup,
  GraphNode,
  Relationship,
  SystemBoundary,
  UseCase,
  UsecaseJsonNode,
  UsecaseNote,
  UsecaseSnapshot,
  UsecaseSymbolKind,
} from '../usecaseTypes.js';
import { DEFAULT_USECASE_CONFIG } from './runtime.js';

export interface ExpectedUsecaseModel {
  actors?: Actor[];
  useCases?: UseCase[];
  systemBoundaries?: SystemBoundary[];
  relationships?: Relationship[];
  notes?: UsecaseNote[];
  jsonNodes?: UsecaseJsonNode[];
  classDefs?: ClassDef[];
  direction?: Direction;
  accTitle?: string;
  accDescription?: string;
}

export const actor = (id: string, label = id, extra: Partial<Actor> = {}): Actor => ({
  id,
  label,
  labelType: 'text',
  type: 'normal',
  business: false,
  classes: [],
  styles: [],
  ...extra,
});
export const useCase = (id: string, label = id, extra: Partial<UseCase> = {}): UseCase => ({
  id,
  label,
  labelType: 'text',
  shape: 'ellipse',
  business: false,
  classes: [],
  styles: [],
  ...extra,
});
export const relationship = (
  id: string,
  source: string,
  target: string,
  extra: Partial<Relationship> = {}
): Relationship => ({
  id,
  explicitId: false,
  source,
  target,
  type: 'association',
  arrowType: 0,
  minlen: 1,
  classes: [],
  styles: [],
  animate: false,
  ...extra,
});

// Expectations come only from the declarative test model below. This module never calls
// a parser, DB factory, model builder, AST utility, serializer or snapshot implementation.
export const expectedSnapshot = (input: ExpectedUsecaseModel): UsecaseSnapshot => {
  const actors = structuredClone(input.actors ?? []);
  const useCases = structuredClone(input.useCases ?? []);
  const systemBoundaries = structuredClone(input.systemBoundaries ?? []);
  const relationships = structuredClone(input.relationships ?? []);
  const notes = structuredClone(input.notes ?? []);
  const jsonNodes = structuredClone(input.jsonNodes ?? []);
  const classDefs = structuredClone(input.classDefs ?? []);
  const direction = input.direction === 'TD' ? 'TB' : (input.direction ?? 'LR');
  const rawTitle = input.accTitle ?? '';
  const rawDescription = input.accDescription ?? '';
  const symbols: [string, UsecaseSymbolKind][] = [
    ...actors.map((node): [string, UsecaseSymbolKind] => [node.id, 'actor']),
    ...useCases.map((node): [string, UsecaseSymbolKind] => [node.id, 'usecase']),
    ...systemBoundaries.map((node): [string, UsecaseSymbolKind] => [node.id, 'boundary']),
    ...jsonNodes.map((node): [string, UsecaseSymbolKind] => [node.id, 'json']),
    ...relationships
      .filter((edge) => edge.explicitId)
      .map((edge): [string, UsecaseSymbolKind] => [edge.id, 'edge']),
  ].sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0));
  const nodeEntries: [string, GraphNode][] = [];
  for (const node of [...actors, ...useCases]) {
    const isActor = 'type' in node;
    const shape = isActor
      ? { normal: 'actor', hollow: 'actor-hollow', awesome: 'actor-awesome', icon: 'actor-icon' }[
          node.type
        ]
      : node.shape;
    nodeEntries.push([
      node.id,
      {
        shape,
        ...(node.label === node.id ? {} : { label: node.label }),
        ...(node.classes.length ? { classes: node.classes } : {}),
        ...(node.styles.length ? { styles: node.styles } : {}),
        attrs: {
          kind: isActor ? 'actor' : 'usecase',
          ...(isActor ? { actorType: node.type } : { useCaseShape: node.shape }),
          business: node.business,
          labelType: node.labelType,
          ...(isActor && node.icon ? { icon: node.icon } : {}),
          ...(node.stereotype ? { stereotype: node.stereotype } : {}),
          ...(node.parentId ? { parentId: node.parentId } : {}),
        },
      },
    ]);
  }
  for (const note of notes) {
    nodeEntries.push([
      note.id,
      {
        label: note.label,
        shape: 'note',
        attrs: { kind: 'note', target: note.target, labelType: note.labelType },
      },
    ]);
  }
  for (const json of jsonNodes) {
    nodeEntries.push([
      json.id,
      {
        label: json.id,
        shape: 'json-table',
        ...(json.classes.length ? { classes: json.classes } : {}),
        ...(json.styles.length ? { styles: json.styles } : {}),
        attrs: {
          kind: 'json',
          value: json.value,
          propertyOrder: json.propertyOrder,
          labelType: 'text',
        },
      },
    ]);
  }
  const edges: GraphEdge[] = relationships.map((edge) => ({
    id: edge.id,
    source: edge.source,
    target: edge.target,
    ...(edge.label ? { label: edge.label } : {}),
    ...(edge.classes.length ? { classes: edge.classes } : {}),
    ...(edge.styles.length ? { styles: edge.styles } : {}),
    attrs: {
      relationshipType: edge.type,
      arrowType: edge.arrowType,
      minlen: edge.minlen,
      explicitId: edge.explicitId,
      animate: edge.animate,
      ...(edge.animation ? { animation: edge.animation } : {}),
      ...(edge.labelType ? { labelType: edge.labelType } : {}),
    },
  }));
  for (const note of notes) {
    edges.push({
      id: `${note.id}-edge`,
      source: note.id,
      target: note.target,
      attrs: {
        relationshipType: 'note',
        arrowType: 2,
        pattern: 'dotted',
        minlen: 1,
        explicitId: false,
        animate: false,
        internal: true,
      },
    });
  }
  const groups = Object.fromEntries(
    systemBoundaries.map((boundary): [string, GraphGroup] => [
      boundary.id,
      {
        ...(boundary.label === boundary.id ? {} : { title: boundary.label }),
        nodes: boundary.members,
        ...(boundary.classes.length ? { classes: boundary.classes } : {}),
        ...(boundary.styles.length ? { styles: boundary.styles } : {}),
        attrs: {
          kind: 'systemBoundary',
          boundaryType: boundary.type,
          labelType: boundary.labelType,
        },
      },
    ])
  );
  return {
    actors,
    useCases,
    systemBoundaries,
    relationships,
    notes,
    jsonNodes,
    classDefs,
    symbols,
    direction,
    relationshipCounter: relationships.filter((edge) => !edge.explicitId).length,
    noteCounter: notes.length,
    diagramTitle: '',
    accTitle: rawTitle.replace(/^\s+/g, ''),
    accDescription: rawDescription.replace(/\n\s+/g, '\n'),
    frontmatterLineOffset: 0,
    config: structuredClone(DEFAULT_USECASE_CONFIG),
    ast: {
      version: 1,
      diagramType: 'usecase',
      header: { keyword: 'usecase', direction },
      ...(rawTitle ? { accTitle: rawTitle } : {}),
      ...(rawDescription ? { accDescr: rawDescription } : {}),
      nodes: Object.fromEntries(nodeEntries),
      edges,
      groups,
      classDefs: Object.fromEntries(
        classDefs.map((definition) => [definition.id, { styles: definition.styles }])
      ),
    },
  };
};
