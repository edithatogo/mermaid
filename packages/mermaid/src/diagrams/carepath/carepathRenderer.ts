import type { Selection } from 'd3';
import rough from 'roughjs';
import { getConfig } from '../../diagram-api/diagramAPI.js';
import type { DrawDefinition, SVG } from '../../diagram-api/types.js';
import { getDiagramElement } from '../../rendering-util/insertElementsForSize.js';
import { setupViewPortForSVG } from '../../rendering-util/setupViewPortForSVG.js';
import { CarepathDb } from './carepathDb.js';
import { layoutCarepath } from './carepathLayout.js';
import type { CarepathSize } from './carepathLayout.js';

type Group = Selection<SVGGElement, unknown, Element | null, unknown>;
interface MeasuredLabel extends CarepathSize {
  group: Group;
}

const draw: DrawDefinition = (_text, id, _version, diagram) => {
  if (!(diagram.db instanceof CarepathDb)) {
    throw new TypeError('Carepath rendering requires its matching production database.');
  }
  const config = getConfig();
  const theme = config.themeVariables as Record<string, unknown>;
  const colour = (name: string): string => {
    const value = theme?.[name];
    if (typeof value !== 'string' || !value) {
      throw new Error(`Carepath requires theme variable ${name}.`);
    }
    return value;
  };
  const svg: SVG = getDiagramElement(id, config.securityLevel);
  const svgNode = svg.node();
  if (!svgNode) {
    throw new Error('Carepath SVG container is unavailable.');
  }
  // Remove only this renderer's prior content when the same host is reused.
  svg.selectChildren('.carepath-root').remove();
  const root = svg.append('g').attr('class', 'carepath-root');
  const edgesLayer = root.append('g').attr('class', 'carepath-edges');
  const labelsLayer = root.append('g').attr('class', 'carepath-labels');
  const configuredSize: unknown = config.fontSize ?? theme?.fontSize;
  const size =
    typeof configuredSize === 'number'
      ? configuredSize
      : typeof configuredSize === 'string'
        ? Number.parseFloat(configuredSize)
        : 16;
  const fontSize = Number.isFinite(size) && size > 0 ? size : 16;
  const lineHeight = fontSize * 1.35;
  const padding = 12;
  const handDrawn = config.look === 'handDrawn';
  const roughSvg = handDrawn ? rough.svg(svgNode) : undefined;
  const seed = config.handDrawnSeed && config.handDrawnSeed > 0 ? config.handDrawnSeed : 1;
  const model = diagram.db.snapshot();
  const fill = colour('primaryColor');
  const foreground = colour('primaryTextColor');
  const border = colour('primaryBorderColor');
  const line = colour('lineColor');

  const measure = (label: string, identity: string, kind: string): MeasuredLabel => {
    const group: Group = labelsLayer
      .append('g')
      .attr('class', `node ${kind}`)
      .attr('data-node-id', identity);
    const text = group
      .append('text')
      .attr('class', 'carepath-label')
      .attr('font-size', fontSize)
      .attr('fill', foreground)
      .attr('xml:space', 'preserve');
    if (typeof config.fontFamily === 'string') {
      text.attr('font-family', config.fontFamily);
    }
    label.split(/\r\n|\r|\n/).forEach((part, index) => {
      text
        .append('tspan')
        .attr('x', 0)
        .attr('y', index * lineHeight)
        .text(part);
    });
    const bounds = text.node()!.getBBox();
    if (![bounds.x, bounds.y, bounds.width, bounds.height].every(Number.isFinite)) {
      throw new Error('Carepath text measurement returned nonfinite bounds.');
    }
    const width = Math.max(24, bounds.width + padding * 2);
    const height = Math.max(fontSize, bounds.height) + padding * 2;
    text.attr(
      'transform',
      `translate(${-bounds.x - bounds.width / 2},${-bounds.y - bounds.height / 2})`
    );
    group
      .insert('rect', ':first-child')
      .attr('class', 'carepath-box')
      .attr('x', -width / 2)
      .attr('y', -height / 2)
      .attr('width', width)
      .attr('height', height)
      .attr('fill', fill)
      .attr('stroke', handDrawn ? 'none' : border)
      .attr('stroke-width', 1.5);
    if (roughSvg) {
      const outline = roughSvg.rectangle(-width / 2, -height / 2, width, height, {
        seed,
        stroke: border,
        strokeWidth: 1.5,
        roughness: 0.6,
      });
      outline.setAttribute('class', 'carepath-rough');
      outline.setAttribute('aria-hidden', 'true');
      group.insert(() => outline, 'text');
    }
    return { group, width, height };
  };

  const nodes = model.nodes.map((node) => measure(node.label, `step:${node.id}`, 'carepath-step'));
  const labels = model.edges.map((edge, index) =>
    edge.label ? measure(edge.label, `edge:${index}`, 'carepath-edge-label') : undefined
  );
  const title = model.title ? measure(model.title, 'title', 'carepath-title') : undefined;
  const geometry = layoutCarepath(
    model.nodes.map((node, index) => ({
      ...node,
      width: nodes[index].width,
      height: nodes[index].height,
    })),
    model.edges.map((edge, index) => ({
      ...edge,
      width: labels[index]?.width ?? 0,
      height: labels[index]?.height ?? 0,
    }))
  );
  geometry.nodes.forEach((node, index) => {
    nodes[index].group
      .attr('transform', `translate(${node.x},${node.y})`)
      .attr('data-carepath-id', node.id)
      .attr('role', 'img')
      .attr('aria-label', node.label || node.id);
  });
  if (title) {
    const top = Math.min(
      0,
      ...geometry.nodes.map((node) => node.y - node.height / 2),
      ...geometry.edges.flatMap((edge) => edge.points.map((point) => point.y))
    );
    title.group.attr('transform', `translate(${title.width / 2},${top - title.height / 2 - 24})`);
  }
  const markerId = `${id}-carepath-arrow`;
  root
    .append('defs')
    .append('marker')
    .attr('id', markerId)
    .attr('viewBox', '0 0 10 10')
    .attr('refX', 10)
    .attr('refY', 5)
    .attr('markerUnits', 'userSpaceOnUse')
    .attr('markerWidth', 8)
    .attr('markerHeight', 8)
    .attr('orient', 'auto')
    .append('path')
    .attr('class', 'carepath-arrow')
    .attr('d', 'M 0 0 L 10 5 L 0 10 Z')
    .attr('fill', line);
  geometry.edges.forEach((edge, index) => {
    edgesLayer
      .append('path')
      .attr('class', 'carepath-edge')
      .attr('data-source', `step:${edge.source}`)
      .attr('data-target', `step:${edge.target}`)
      .attr('data-carepath-edge', index)
      .attr('fill', 'none')
      .attr('stroke', line)
      .attr('stroke-width', 1.5)
      .attr(
        'd',
        edge.points
          .map((point, pointIndex) => `${pointIndex ? 'L' : 'M'} ${point.x} ${point.y}`)
          .join(' ')
      )
      .attr('marker-end', `url(#${markerId})`)
      .attr('role', 'img')
      .attr('aria-label', `${edge.source} to ${edge.target}${edge.label ? `: ${edge.label}` : ''}`);
    const label = labels[index];
    if (label && edge.labelBox) {
      label.group.attr('transform', `translate(${edge.labelBox.x},${edge.labelBox.y})`);
    }
  });
  setupViewPortForSVG(svg, 16, 'carepathDiagram', true);
};

export const renderer = { draw };
