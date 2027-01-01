import { line } from 'd3';
import { layout as dagreLayout } from 'dagre-d3-es/src/dagre/index.js';
import { Graph } from 'dagre-d3-es/src/graphlib/index.js';
import rough from 'roughjs';
import { getConfig } from '../../config.js';
import type { DiagramRenderer, DrawDefinition, SVGGroup } from '../../diagram-api/types.js';
import { selectSvgElement } from '../../rendering-util/selectSvgElement.js';
import { setupViewPortForSVG } from '../../rendering-util/setupViewPortForSVG.js';
import { parseFontSize } from '../../utils.js';
import type { CarepathDb } from './carepathDb.js';
import { getCarepathTheme } from './styles.js';

interface Point {
  x: number;
  y: number;
}

interface LayoutNode extends Point {
  width: number;
  height: number;
}

interface LayoutEdge extends LayoutNode {
  labelpos: 'r';
  labeloffset: number;
  points: Point[];
}

interface LayoutGraph {
  rankdir: 'TB';
  nodesep: number;
  edgesep: number;
  ranksep: number;
  marginx: number;
  marginy: number;
}

const validateXmlText = (value: string, field: string): void => {
  for (const character of value) {
    const codePoint = character.codePointAt(0)!;
    if (
      codePoint === 0x9 ||
      codePoint === 0xa ||
      codePoint === 0xd ||
      (codePoint >= 0x20 && codePoint <= 0xd7ff) ||
      (codePoint >= 0xe000 && codePoint <= 0xfffd) ||
      (codePoint >= 0x10000 && codePoint <= 0x10ffff)
    ) {
      continue;
    }
    const name = `U+${codePoint.toString(16).toUpperCase().padStart(4, '0')}`;
    throw new Error(`Cannot render Carepath ${field}: ${name} is not permitted in XML 1.0.`);
  }
};

const normalizeLineEndings = (value: string): string => value.replace(/\r\n?/g, '\n');

/**
 * All text is SVG text data, including markup-looking input. Normalize XML line
 * endings to LF, while explicit tspan positions provide the displayed line layout.
 * Measurements happen in the same inherited font as the final rendered label.
 */
const drawLabel = (parent: SVGGroup, label: string, className: string, fontSize: number) => {
  const text = parent
    .append('text')
    .attr('class', className)
    .attr('xml:space', 'preserve')
    .style('white-space', 'pre');
  const parts = normalizeLineEndings(label).split(/(\n)/);
  const lineHeight = fontSize * 1.4;
  for (let index = 0; index < parts.length; index += 2) {
    text
      .append('tspan')
      .attr('x', 0)
      .attr('y', (index / 2) * lineHeight)
      .text(parts[index] + (parts[index + 1] ?? ''));
  }
  const bounds = text.node()!.getBBox();
  if (![bounds.x, bounds.y, bounds.width, bounds.height].every(Number.isFinite)) {
    throw new Error('Carepath label measurement produced nonfinite bounds.');
  }
  text.attr(
    'transform',
    `translate(${-bounds.x - bounds.width / 2},${-bounds.y - bounds.height / 2})`
  );
  return {
    text,
    width: bounds.width,
    height: Math.max(bounds.height, Math.ceil(parts.length / 2) * lineHeight),
  };
};

const draw: DrawDefinition = (_text, id, _version, diagram) => {
  const model = (diagram.db as CarepathDb).snapshot();
  // JSON permits characters that XML cannot represent. Check the complete
  // snapshot before touching the target SVG, without changing parser/DB data.
  model.nodes.forEach((node) => validateXmlText(node.label, `node ${node.id} label`));
  model.edges.forEach((edge, index) =>
    validateXmlText(edge.label, `edge ${index + 1} (${edge.source} → ${edge.target}) label`)
  );
  validateXmlText(model.title, 'title');
  validateXmlText(model.accTitle, 'accTitle');
  validateXmlText(model.accDescr, 'accDescr');
  const config = getConfig();
  const theme = getCarepathTheme();
  const configuredFontSize = parseFontSize(config.fontSize ?? theme.fontSize)[0];
  const fontSize =
    configuredFontSize && Number.isFinite(configuredFontSize) && configuredFontSize > 0
      ? configuredFontSize
      : 16;
  const svg = selectSvgElement(id);
  if (svg.empty()) {
    throw new Error(`Carepath SVG ${id} was not found in the rendering context.`);
  }
  svg.selectAll('g.carepath-root').remove();
  const handDrawn = config.look === 'handDrawn';
  const root = svg
    .append('g')
    .attr('class', 'carepath-root')
    .attr('data-look', handDrawn ? 'handDrawn' : 'classic')
    .style('font-family', config.fontFamily ?? theme.fontFamily)
    .style('font-size', `${fontSize}px`);
  const edgeLayer = root.append('g').attr('class', 'carepath-edges');
  const nodeLayer = root.append('g').attr('class', 'carepath-nodes');
  const labelLayer = root.append('g').attr('class', 'carepath-edge-labels');
  const roughSvg = handDrawn ? rough.svg(svg.node()!) : undefined;
  const seed = config.handDrawnSeed ?? 0;
  const graph = new Graph<LayoutGraph, LayoutNode, LayoutEdge>({ multigraph: true });
  graph.setGraph({
    rankdir: 'TB',
    nodesep: 48,
    edgesep: 32,
    ranksep: 64,
    marginx: 0,
    marginy: 0,
  });

  // Graphlib uses string-keyed objects internally. Ordinal layout keys keep all
  // user identifiers, including __proto__ and constructor, ordinary model data.
  const layoutKeys = new Map(model.nodes.map((node, index) => [node.id, `n${index}`]));
  const nodeGroups = model.nodes.map((node, index) => {
    const group = nodeLayer
      .append('g')
      .attr('class', 'node')
      .attr('id', `${id}-carepath-node-${index}`)
      .attr('data-node-id', node.id)
      .attr('role', 'graphics-symbol')
      .attr('aria-roledescription', 'step')
      .attr('aria-labelledby', `${id}-carepath-node-title-${index}`);
    // Mermaid serializes through HTML innerHTML. Title text escapes markup-like
    // labels safely in the resulting SVG XML, including its accessible names.
    group
      .append('title')
      .attr('id', `${id}-carepath-node-title-${index}`)
      .text(normalizeLineEndings(node.label || node.id));
    const label = drawLabel(group, node.label, 'carepath-node-label', fontSize);
    const dimensions = {
      width: Math.max(48, label.width + 32),
      height: Math.max(36, label.height + 24),
      x: 0,
      y: 0,
    };
    graph.setNode(layoutKeys.get(node.id)!, dimensions);
    group
      .insert('rect', ':first-child')
      .attr('class', 'carepath-node-shape')
      .attr('x', -dimensions.width / 2)
      .attr('y', -dimensions.height / 2)
      .attr('width', dimensions.width)
      .attr('height', dimensions.height)
      .attr('fill', theme.primaryColor)
      .attr('stroke', handDrawn ? 'none' : theme.primaryBorderColor)
      .attr('stroke-width', 1.5);
    if (roughSvg) {
      // The visible fill retains the semantic rectangular footprint. Rough.js
      // draws its outline without moving the label, layout, or edge anchors.
      const outline = roughSvg.rectangle(
        -dimensions.width / 2,
        -dimensions.height / 2,
        dimensions.width,
        dimensions.height,
        {
          seed,
          roughness: 0.7,
          preserveVertices: true,
          stroke: theme.primaryBorderColor,
          strokeWidth: 1.5,
        }
      );
      group.insert(() => outline, 'text').attr('class', 'carepath-node-outline');
    }
    return group;
  });

  const edgeLabels = model.edges.map((edge, index) => {
    const group = labelLayer.append('g').attr('id', `${id}-carepath-edge-label-${index}`);
    const label = drawLabel(group, edge.label, 'carepath-edge-label', fontSize);
    label.text
      .attr('id', `${id}-carepath-edge-label-text-${index}`)
      .attr('data-label-owner', 'edge')
      .attr('data-label-owner-id', `${id}-carepath-edge-${index}`);
    graph.setEdge(
      layoutKeys.get(edge.source)!,
      layoutKeys.get(edge.target)!,
      {
        width: label.width,
        height: label.height,
        x: 0,
        y: 0,
        labelpos: 'r',
        labeloffset: 12,
        points: [],
      },
      String(index)
    );
    return group;
  });

  if (model.nodes.length > 0) {
    dagreLayout(graph, {});
  }
  model.nodes.forEach((node, index) => {
    const position = graph.node(layoutKeys.get(node.id)!)!;
    nodeGroups[index].attr('transform', `translate(${position.x},${position.y})`);
  });

  const markerId = `${id}-carepath-arrow`;
  if (model.edges.length > 0) {
    root
      .append('defs')
      .append('marker')
      .attr('id', markerId)
      .attr('viewBox', '0 0 10 6')
      .attr('refX', 10)
      .attr('refY', 3)
      .attr('markerWidth', 10)
      .attr('markerHeight', 6)
      .attr('markerUnits', 'userSpaceOnUse')
      .attr('orient', 'auto')
      .append('path')
      .attr('class', 'carepath-arrow')
      .attr('d', 'M 0 0 L 10 3 L 0 6 Z')
      .attr('fill', theme.lineColor);
  }

  const edgeLine = line<Point>()
    .x((point) => point.x)
    .y((point) => point.y);
  model.edges.forEach((edge, index) => {
    const position = graph.edge(
      layoutKeys.get(edge.source)!,
      layoutKeys.get(edge.target)!,
      String(index)
    )!;
    const path = edgeLine(position.points);
    if (!path || position.points.some((point) => !Number.isFinite(point.x + point.y))) {
      throw new Error(`Carepath edge ${index} has invalid layout coordinates.`);
    }
    const edgePath = roughSvg
      ? edgeLayer
          .append(() =>
            roughSvg.path(path, {
              seed,
              roughness: 0.6,
              preserveVertices: true,
              disableMultiStroke: true,
              stroke: theme.lineColor,
              strokeWidth: 1.5,
            })
          )
          .select<SVGPathElement>('path')
      : edgeLayer.append('path').attr('d', path);
    edgePath
      .attr('class', 'edge carepath-edge')
      .attr('id', `${id}-carepath-edge-${index}`)
      .attr('data-source', edge.source)
      .attr('data-target', edge.target)
      .attr('role', 'graphics-symbol')
      .attr('aria-roledescription', 'transition')
      .attr('aria-labelledby', `${id}-carepath-edge-title-${index}`)
      .attr('fill', 'none')
      .attr('stroke', theme.lineColor)
      .attr('stroke-width', 1.5)
      .attr('marker-end', `url(#${markerId})`);
    edgePath
      .append('title')
      .attr('id', `${id}-carepath-edge-title-${index}`)
      .text(normalizeLineEndings(edge.label || `${edge.source} → ${edge.target}`));
    edgeLabels[index].attr('transform', `translate(${position.x},${position.y})`);
  });

  if (model.title) {
    // Measure after positioning all graph content. Inserting the title before
    // the viewport helper includes even a title wider than the graph itself.
    const graphBounds = root.node()!.getBBox();
    const title = root.append('g').attr('class', 'carepath-title-group');
    const titleBounds = drawLabel(title, model.title, 'carepath-title', fontSize);
    titleBounds.text
      .attr('id', `${id}-carepath-title-text`)
      .attr('data-label-owner', 'title')
      .attr('data-label-owner-id', svg.attr('id'));
    title.attr(
      'transform',
      `translate(${graphBounds.x + graphBounds.width / 2},${graphBounds.y - 24 - titleBounds.height / 2})`
    );
  }

  setupViewPortForSVG(svg, 20, 'carepath', true);
  // configureSvgSize replaces the SVG style attribute. Set the real background
  // afterwards so text outside filled nodes has the current theme's backdrop.
  svg.style('background-color', theme.background);
  const viewBox = svg.attr('viewBox').trim().split(/\s+/).map(Number);
  if (
    viewBox.length !== 4 ||
    !viewBox.every(Number.isFinite) ||
    viewBox[2] <= 0 ||
    viewBox[3] <= 0
  ) {
    throw new Error('Carepath rendering requires a finite positive SVG viewBox.');
  }
};

export const renderer: DiagramRenderer = { draw };
