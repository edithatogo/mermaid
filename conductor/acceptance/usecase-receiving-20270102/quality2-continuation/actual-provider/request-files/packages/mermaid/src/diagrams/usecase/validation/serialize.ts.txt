import type { JsonValue } from '../../../../../../skills/mermaid-diagram-synthesizer/scripts/lib/grammar-contracts.js';
import type {
  Actor,
  LabelType,
  Relationship,
  UseCase,
  UsecaseJsonNode,
  UsecaseSnapshot,
} from '../usecaseTypes.js';

// Plain usecase strings intentionally preserve backslashes; JSON alone has escapes.
const quoted = (value: string): string => {
  if (!value.includes('"')) {
    return `"${value}"`;
  }
  if (!value.includes("'")) {
    return `'${value}'`;
  }
  throw new Error('Plain usecase labels containing both quote types require entity codes');
};
const label = (value: string, type: LabelType): string =>
  type === 'markdown' ? `"\`${value}\`"` : quoted(value);
const classes = (names: readonly string[]): string => (names.length ? `:::${names.join(',')}` : '');
const styles = (values: readonly string[]): string =>
  values.map((value) => value.replaceAll(',', '\\,')).join(',');

const declaration = (node: Actor | UseCase): string => {
  const actor = 'type' in node;
  const name = `${node.id}${!actor && node.shape === 'rect' ? '[' : '('}${label(node.label, node.labelType)}${!actor && node.shape === 'rect' ? ']' : ')'}`;
  const metadata = actor
    ? node.type === 'icon'
      ? [`icon: ${quoted(node.icon!)}`]
      : [`type: ${node.type}`]
    : [];
  metadata.push(`business: ${node.business}`);
  return `${actor ? 'actor ' : ''}${name}@{ ${metadata.join(', ')} }${node.stereotype ? ` <<${node.stereotype}>>` : ''}${classes(node.classes)}`;
};

const operator = (edge: Relationship): string => {
  if (edge.type === 'include' || edge.type === 'extend') {
    return `..> : ${edge.type}`;
  }
  if (edge.type === 'generalization') {
    return '--|>';
  }
  const dashes = '-'.repeat(edge.minlen + 1);
  const caption =
    edge.label !== undefined ? label(edge.label, edge.labelType ?? 'text') : undefined;
  switch (edge.arrowType) {
    case 0:
      return caption === undefined ? `${dashes}>` : `-- ${caption} ${dashes}>`;
    case 1:
      return caption === undefined ? `<${dashes}` : `<-- ${caption} ${dashes}`;
    case 2:
      return caption === undefined ? dashes : `-- ${caption} ${dashes}`;
    case 3:
      return caption === undefined ? '--o' : `-- ${caption} --o`;
    case 4:
      return caption === undefined ? '--x' : `-- ${caption} --x`;
    case 5:
      return caption === undefined ? 'o--' : `o-- ${caption} --`;
    case 6:
      return caption === undefined ? 'x--' : `x-- ${caption} --`;
  }
};

const jsonSource = (node: UsecaseJsonNode): string => {
  const emit = (value: unknown, pointer: string): string => {
    if (Array.isArray(value)) {
      return `[${value.map((item, index) => emit(item, `${pointer}/${index}`)).join(',')}]`;
    }
    if (value !== null && typeof value === 'object') {
      const record = value as Record<string, unknown>;
      const order = node.propertyOrder[pointer] ?? Object.keys(record);
      return `{${order.map((key) => `${JSON.stringify(key)}:${emit(record[key], `${pointer}/${key.replaceAll('~', '~0').replaceAll('/', '~1')}`)}`).join(',')}}`;
    }
    const result = JSON.stringify(value);
    if (result === undefined || (typeof value === 'number' && !Number.isFinite(value))) {
      throw new Error('Cannot serialize a non-JSON usecase value');
    }
    return result;
  };
  return emit(node.value, '');
};

/** Reconstruct canonical source from semantic fields, never by replaying input/AST source. */
export const serializeUsecase = (value: JsonValue): string => {
  const snapshot = value as unknown as UsecaseSnapshot;
  const lines = ['usecase-beta', `direction ${snapshot.direction}`];
  const title = snapshot.ast?.accTitle ?? snapshot.accTitle;
  const description = snapshot.ast?.accDescr ?? snapshot.accDescription;
  if (title) {
    lines.push(`accTitle: ${title}`);
  }
  if (description) {
    lines.push(
      /[\n\r]/.test(description) ? `accDescr {\n${description}\n}` : `accDescr: ${description}`
    );
  }
  for (const definition of snapshot.classDefs) {
    lines.push(`classDef ${definition.id} ${styles(definition.styles)}`);
  }
  // First appearances preserve each node kind's declaration order. Repeated equivalent
  // declarations in boundaries then preserve both membership and the member ordering.
  const nodes = [...snapshot.actors, ...snapshot.useCases];
  for (const node of nodes) {
    lines.push(declaration(node));
  }
  for (const boundary of snapshot.systemBoundaries) {
    lines.push(
      `systemBoundary ${boundary.id}(${label(boundary.label, boundary.labelType)})@{ type: ${boundary.type} }${classes(boundary.classes)}`
    );
    for (const id of boundary.members) {
      const node = nodes.find((candidate) => candidate.id === id);
      if (!node) {
        throw new Error(`Boundary member '${id}' is absent from the semantic snapshot`);
      }
      lines.push(`  ${declaration(node)}`);
    }
    lines.push('end');
  }
  for (const node of snapshot.jsonNodes) {
    lines.push(`json ${node.id}@${jsonSource(node)}${classes(node.classes)}`);
  }
  for (const edge of snapshot.relationships) {
    lines.push(
      `${edge.source} ${edge.explicitId ? `${edge.id}@` : ''}${operator(edge)} ${edge.target}`
    );
    if (edge.explicitId && (edge.animate || edge.animation)) {
      lines.push(
        `${edge.id}@{ ${edge.animation ? `animation: ${edge.animation}` : 'animate: true'} }`
      );
    }
    if (edge.classes.length) {
      lines.push(`class ${edge.id} ${edge.classes.join(',')}`);
    }
  }
  for (const note of snapshot.notes) {
    lines.push(`note for ${note.target} ${label(note.label, note.labelType)}`);
  }
  for (const node of [
    ...nodes,
    ...snapshot.systemBoundaries,
    ...snapshot.jsonNodes,
    ...snapshot.relationships,
  ]) {
    if (node.styles.length) {
      lines.push(`style ${node.id} ${styles(node.styles)}`);
    }
  }
  return `${lines.join('\n')}\n`;
};
