import type { ParsedDiagram, ParsedNode } from './parser/bpmn.parser.js';

function validateEvent(node: ParsedNode | undefined, role: 'source' | 'target'): void {
  if (node?.kind !== 'event') {
    return;
  }

  const positions = role === 'source' ? ['throw', 'end'] : ['start', 'intermediate', 'boundary'];
  if (node.qualifier === 'message' && positions.includes(node.keyword)) {
    return;
  }

  const expected =
    role === 'source'
      ? 'a message throwing intermediate or message end event'
      : 'a message start, catching intermediate or boundary event';
  throw new Error(`BPMN error: message flow ${role} "${node.id}" must be ${expected}.`);
}

/** Check message-event roles without adding restrictions to other BPMN flow endpoints. */
export function validateMessageEventEndpoints(diagram: ParsedDiagram): void {
  const nodes = new Map(diagram.nodes.map((node) => [node.id, node]));
  for (const flow of diagram.flows) {
    if (flow.kind === 'message') {
      validateEvent(nodes.get(flow.from), 'source');
      validateEvent(nodes.get(flow.to), 'target');
    }
  }
}
