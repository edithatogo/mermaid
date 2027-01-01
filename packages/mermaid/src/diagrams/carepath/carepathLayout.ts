import { layout } from 'dagre-d3-es/src/dagre/index.js';
import { Graph } from 'dagre-d3-es/src/graphlib/index.js';
import type { CarepathEdge, CarepathNode } from './carepathTypes.js';

export interface CarepathSize {
  width: number;
  height: number;
}
export interface CarepathPoint {
  x: number;
  y: number;
}
export interface CarepathBox extends CarepathSize, CarepathPoint {}
export interface CarepathLayout {
  nodes: (CarepathNode & CarepathBox)[];
  edges: (CarepathEdge & { points: CarepathPoint[]; labelBox?: CarepathBox })[];
}

/** Reuse Mermaid's installed Dagre for cycles, self-loops and parallel labelled edges. */
export function layoutCarepath(
  nodes: readonly (CarepathNode & CarepathSize)[],
  edges: readonly (CarepathEdge & CarepathSize)[]
): CarepathLayout {
  const graph = new Graph({ directed: true, multigraph: true });
  graph.setGraph({ rankdir: 'LR', nodesep: 48, ranksep: 64, edgesep: 32 });
  const ids = new Map(nodes.map((node, index) => [node.id, `n${index}`]));
  if (ids.size !== nodes.length) {
    throw new Error('Carepath layout requires unique node identifiers.');
  }
  for (const node of nodes) {
    if (![node.width, node.height].every((size) => Number.isFinite(size) && size > 0)) {
      throw new Error('Carepath node dimensions must be finite and positive.');
    }
    graph.setNode(ids.get(node.id)!, { width: node.width, height: node.height });
  }
  edges.forEach((edge, index) => {
    const from = ids.get(edge.source);
    const to = ids.get(edge.target);
    if (from === undefined || to === undefined) {
      throw new Error('Carepath layout requires declared edge endpoints.');
    }
    if (![edge.width, edge.height].every((size) => Number.isFinite(size) && size >= 0)) {
      throw new Error('Carepath edge label dimensions must be finite and nonnegative.');
    }
    graph.setEdge(from, to, { width: edge.width, height: edge.height, labelpos: 'c' }, `e${index}`);
  });
  layout(graph, {});
  return {
    nodes: nodes.map((node) => {
      const position = graph.node(ids.get(node.id)!) as CarepathPoint;
      return { ...node, x: position.x, y: position.y };
    }),
    edges: edges.map((edge, index) => {
      const position = graph.edge(
        ids.get(edge.source)!,
        ids.get(edge.target)!,
        `e${index}`
      ) as CarepathPoint & { points: CarepathPoint[] };
      return {
        source: edge.source,
        target: edge.target,
        label: edge.label,
        points: position.points.map(({ x, y }) => ({ x, y })),
        ...(edge.label
          ? { labelBox: { x: position.x, y: position.y, width: edge.width, height: edge.height } }
          : {}),
      };
    }),
  };
}
