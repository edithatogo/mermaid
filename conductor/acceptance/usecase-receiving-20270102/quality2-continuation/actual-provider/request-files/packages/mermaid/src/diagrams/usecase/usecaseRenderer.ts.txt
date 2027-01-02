import { select } from 'd3';
import { getConfig } from '../../diagram-api/diagramAPI.js';
import type { DrawDefinition, SVG } from '../../diagram-api/types.js';
import { log } from '../../logger.js';
import { getDiagramElement } from '../../rendering-util/insertElementsForSize.js';
import { getRegisteredLayoutAlgorithm, render } from '../../rendering-util/render.js';
import { getUsecaseSystemBoundaryGeometry } from '../../rendering-util/rendering-elements/clusters.js';
import { prepareUsecasePaint } from './usecasePaintGeometry.js';
import { markdownToLines } from '../../rendering-util/handle-markdown-text.js';
import { setupViewPortForSVG } from '../../rendering-util/setupViewPortForSVG.js';
import type { UsecaseLayoutData, UsecaseLayoutEdge, UsecaseLayoutNode } from './usecaseTypes.js';
import utils from '../../utils.js';
import { repairUsecaseActorAttachments } from './usecaseAttachments.js';
import type { UsecaseDB } from './usecaseTypes.js';

export const USECASE_MARKERS: UsecaseLayoutData['markers'] = [
  'point',
  'circle',
  'cross',
  'extension',
];

const ACTOR_SHAPES: Record<string, true> = {
  usecaseActor: true,
  usecaseActorHollow: true,
  usecaseActorAwesome: true,
  usecaseActorIcon: true,
};

const usecaseDomFragment = (value: string): string =>
  /^[\w-]+$/.test(value)
    ? value
    : value.replace(/[^\w-]+/g, '_').replace(/^_+|_+$/g, '') || 'element';

export const usecaseDomId = (diagramId: string, modelId: string): string => {
  const [safeDiagramId, safeModelId] = [diagramId, modelId].map(usecaseDomFragment);
  return `usecase-${safeDiagramId}-${safeModelId}`;
};

const usecaseNodeDomId = (modelId: string): string => `usecase-${usecaseDomFragment(modelId)}`;

const getAccessibleLabel = (label: string, labelType?: string): string => {
  if (labelType !== 'markdown') {
    return label;
  }
  return markdownToLines(label)
    .map((line) => line.map((word) => word.content).join(' '))
    .join('\n');
};

export const getUsecaseNodeAccessibleName = (node: UsecaseLayoutNode): string => {
  const label = getAccessibleLabel(node.label ?? node.id, node.labelType);
  if (ACTOR_SHAPES[node.shape]) {
    const variant = node.actorType && node.actorType !== 'normal' ? `${node.actorType} ` : '';
    const business = node.business ? 'business ' : '';
    const stereotype = node.stereotype ? `, stereotype ${node.stereotype}` : '';
    return `${business}${variant}actor ${label}${stereotype}`;
  }
  if (node.shape === 'note') {
    return `Note for ${node.noteTargetLabel ?? node.noteTarget ?? ''}: ${label}`;
  }
  if (node.shape === 'usecaseJsonTable') {
    const rows = (node.jsonRows ?? [])
      .map((row) => `${row.accessibleKey}: ${row.value}`)
      .join('; ');
    return rows ? `${label}: ${rows}` : label;
  }
  const stereotype = node.stereotype ? `, stereotype ${node.stereotype}` : '';
  return `${node.business ? 'business ' : ''}use case ${label}${stereotype}`;
};

export const getUsecaseBoundaryAccessibleName = (
  boundary: Extract<UsecaseLayoutData['nodes'][number], { isGroup: true }>
): string =>
  `${boundary.boundaryType} system boundary ${getAccessibleLabel(
    boundary.label ?? boundary.id,
    boundary.labelType
  )}`;

export const getUsecaseEdgeAccessibleName = (edge: UsecaseLayoutEdge): string => {
  if (edge.relationshipType === 'note') {
    return '';
  }
  const relation =
    edge.relationshipType === 'association' && edge.label
      ? `association ${getAccessibleLabel(edge.label, edge.labelType)}`
      : edge.relationshipType;
  return `${relation} from ${edge.sourceLabel} to ${edge.targetLabel}`;
};

const escapePlainLabel = (label: string): string =>
  label.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const escapeMarkdownMarkers = (label: string): string => label.replace(/([*[\\\]_`])/g, '\\$1');

interface UsecaseAccessibleNames {
  nodes: ReadonlyMap<string, string>;
  edges: ReadonlyMap<string, string>;
}

type UsecaseRenderingNode = UsecaseLayoutData['nodes'][number] & {
  hasFoldedStereotype?: boolean;
  semanticShape?: UsecaseLayoutData['nodes'][number]['shape'];
};

export const prepareUsecaseLayoutData = (
  data: UsecaseLayoutData,
  diagramId: string
): UsecaseLayoutData => {
  data.diagramId = diagramId;
  data.markers = [...USECASE_MARKERS];
  for (const node of data.nodes) {
    const renderingNode = node as UsecaseRenderingNode;
    renderingNode.semanticShape = node.shape;
    renderingNode.domId = usecaseNodeDomId(node.id);
    if (node.label !== undefined && node.labelType === 'text') {
      node.label = escapePlainLabel(node.label);
    }
    if (node.stereotype) {
      node.stereotype = escapePlainLabel(node.stereotype);
    }
    if (!node.isGroup && node.shape === 'usecaseJsonTable') {
      node.jsonRows = node.jsonRows?.map((row) => ({
        ...row,
        key: escapePlainLabel(row.key),
        value: escapePlainLabel(row.value),
      }));
    }
    if (
      !node.isGroup &&
      (node.shape === 'usecaseEllipse' || node.shape === 'rect') &&
      node.stereotype
    ) {
      const label = node.label ?? escapePlainLabel(node.id);
      node.label = `«${escapeMarkdownMarkers(node.stereotype)}»<br/>${
        node.labelType === 'text' ? escapeMarkdownMarkers(label) : label
      }`;
      node.labelType = 'markdown';
      renderingNode.hasFoldedStereotype = true;
      delete node.stereotype;
    }
  }
  for (const edge of data.edges) {
    if (edge.label !== undefined && edge.labelType === 'text') {
      edge.label = escapePlainLabel(edge.label);
    }
  }
  return data;
};

/** Keep subpixel text advances inside the real foreignObject viewport without moving the text. */
export const padUsecaseHtmlLabelViewports = (svg: SVG): void => {
  svg.selectAll<SVGForeignObjectElement, unknown>('foreignObject').each(function () {
    if (this.hasAttribute('data-usecase-label-padding')) {
      return;
    }
    const width = Number(this.getAttribute('width'));
    const height = Number(this.getAttribute('height'));
    if (!(width > 0 && height > 0) || !this.firstElementChild) {
      return;
    }
    const inset = 1;
    const wrapper = this.ownerDocument.createElementNS('http://www.w3.org/1999/xhtml', 'div');
    wrapper.style.display = 'block';
    wrapper.style.padding = `${inset}px`;
    wrapper.style.width = `${width}px`;
    for (const background of this.querySelectorAll<HTMLElement>('.labelBkg, span.edgeLabel')) {
      background.style.display = 'block';
    }
    // One measured background avoids compounding the theme's alpha on nested text boxes.
    for (const text of this.querySelectorAll<HTMLElement>('span.edgeLabel, span.edgeLabel p')) {
      text.style.background = 'none';
    }
    while (this.firstChild) {
      wrapper.appendChild(this.firstChild);
    }
    this.appendChild(wrapper);
    this.setAttribute('x', String(Number(this.getAttribute('x') ?? 0) - inset));
    this.setAttribute('y', String(Number(this.getAttribute('y') ?? 0) - inset));
    this.setAttribute('width', String(width + inset * 2));
    this.setAttribute('height', String(height + inset * 2));
    this.setAttribute('data-usecase-label-padding', '');
  });
};

/**
 * A solid, theme-derived label body keeps text readable under a Rough outline.
 * Replace only the hatch fill: layout dimensions, outline paths and labels stay intact.
 */
export const solidifyUsecaseLabelBodies = (svg: SVG, data: UsecaseLayoutData): void => {
  for (const node of data.nodes) {
    const shape = (node as UsecaseRenderingNode).semanticShape ?? node.shape;
    if (node.look !== 'handDrawn' || (!node.isGroup && shape !== 'rect' && shape !== 'note')) {
      continue;
    }
    const element = svg.select<SVGGElement>(`#${node.domId}`);
    const bodies = node.isGroup
      ? (() => {
          const geometry = getUsecaseSystemBoundaryGeometry(node, node.labelBBox);
          return [
            {
              selector: '.boundary-body',
              x: geometry.x,
              y: geometry.bodyY,
              width: geometry.width,
              height: geometry.bodyHeight,
            },
            ...(node.boundaryType === 'package'
              ? [
                  {
                    selector: '.boundary-tab',
                    x: geometry.x,
                    y: geometry.y,
                    width: geometry.tabWidth,
                    height: geometry.tabHeight,
                  },
                ]
              : []),
          ];
        })()
      : [
          {
            selector: '.label-container',
            x: -(node.width ?? 0) / 2,
            y: -(node.height ?? 0) / 2,
            width: node.width ?? 0,
            height: node.height ?? 0,
          },
        ];
    for (const body of bodies) {
      const container = element.select<SVGGElement>(body.selector).node();
      const hatch = container?.firstElementChild;
      if (
        !container ||
        hatch?.localName !== 'path' ||
        [...container.children].filter((child) => child.localName === 'path').length < 2
      ) {
        continue;
      }
      const paint = getComputedStyle(hatch);
      const fill = paint.fill && paint.fill !== 'none' ? paint.fill : paint.stroke;
      if (!fill || fill === 'none') {
        continue;
      }
      const backdrop = container.ownerDocument.createElementNS(
        'http://www.w3.org/2000/svg',
        'rect'
      );
      for (const property of ['x', 'y', 'width', 'height'] as const) {
        backdrop.setAttribute(property, String(body[property]));
      }
      backdrop.setAttribute('fill', fill);
      backdrop.setAttribute('stroke', 'none');
      backdrop.style.fill = fill;
      backdrop.style.stroke = 'none';
      backdrop.setAttribute('class', 'usecase-label-body');
      container.replaceChild(backdrop, hatch);
      for (const path of container.querySelectorAll('path[stroke-dasharray]')) {
        if (
          path
            .getAttribute('stroke-dasharray')
            ?.split(/[\s,]+/)
            .every((value) => Number(value) === 0)
        ) {
          path.removeAttribute('stroke-dasharray');
        }
      }
    }
  }
};

export const annotateUsecaseElements = (
  svg: SVG,
  data: UsecaseLayoutData,
  accessibleNames: UsecaseAccessibleNames
) => {
  for (const node of data.nodes) {
    const stableDomId =
      typeof node.domId === 'string' ? node.domId : usecaseDomId(data.diagramId, node.id);
    const element = svg.select<SVGGElement>(`#${stableDomId}`);
    const kind = node.isGroup
      ? 'boundary'
      : ACTOR_SHAPES[node.shape]
        ? 'actor'
        : node.shape === 'note'
          ? 'note'
          : node.shape === 'usecaseJsonTable'
            ? 'json'
            : 'usecase';
    const accessibleName = accessibleNames.nodes.get(node.id) ?? node.id;
    element
      .attr('data-node-id', node.id)
      .attr('data-usecase-id', node.id)
      .attr('data-usecase-kind', kind)
      .attr('role', node.isGroup ? 'group' : 'img')
      .attr('aria-label', accessibleName);
    prepareUsecasePaint(element);
    // Select the actual HTML text owner once per foreignObject. SVG text stays
    // directly available through its native text element.
    element.selectAll<SVGForeignObjectElement, unknown>('foreignObject').each(function () {
      if (!this.querySelector('[data-audit-html-label]')) {
        const label = this.querySelector('.nodeLabel, .edgeLabel') ?? this.firstElementChild;
        label?.setAttribute('data-audit-html-label', '');
      }
    });
    if (ACTOR_SHAPES[node.shape]) {
      element
        .selectAll('.label text, .label [data-audit-html-label]')
        .attr('data-label-placement', 'external');
    }
    if (
      !node.isGroup &&
      (node.shape === 'usecaseEllipse' || node.shape === 'rect') &&
      'hasFoldedStereotype' in node &&
      node.hasFoldedStereotype === true
    ) {
      const root = element.node();
      const htmlLabel = root?.querySelector('.nodeLabel');
      const container = htmlLabel?.querySelector('p') ?? htmlLabel;
      const firstLabelNode = container?.firstChild;
      if (container && firstLabelNode?.nodeType === 3) {
        const stereotype = container.ownerDocument.createElement('span');
        stereotype.className = 'usecase-stereotype';
        container.insertBefore(stereotype, firstLabelNode);
        stereotype.appendChild(firstLabelNode);
      } else {
        root
          ?.querySelector('.label tspan tspan, .label tspan')
          ?.classList.add('usecase-stereotype');
      }
    }
  }

  // Index the edges by id so the paths are matched in a single pass instead of
  // re-scanning every path for each edge.
  const edgesById = new Map(data.edges.map((edge) => [edge.id, edge]));
  svg.selectAll<SVGPathElement, unknown>('path[data-et="edge"]').each(function () {
    const edge = edgesById.get(this.getAttribute('data-id') ?? '');
    if (!edge) {
      return;
    }
    const path = select(this);
    path
      .attr('id', usecaseDomId(data.diagramId, edge.id))
      .attr('data-source', edge.source)
      .attr('data-target', edge.target)
      .attr('data-usecase-id', edge.id)
      .attr('data-usecase-kind', edge.internal ? 'note-connector' : 'relationship');
    if (edge.internal) {
      path.attr('aria-hidden', 'true');
    } else {
      path.attr('role', 'img').attr('aria-label', accessibleNames.edges.get(edge.id) ?? edge.id);
    }
  });

  svg.selectAll<SVGGElement, unknown>('g.edgeLabel > g.label[data-id]').each(function () {
    const edge = edgesById.get(this.getAttribute('data-id') ?? '');
    if (!edge) {
      return;
    }
    const ownerId = usecaseDomId(data.diagramId, edge.id);
    for (const foreign of this.querySelectorAll('foreignObject')) {
      const label = foreign.querySelector('.edgeLabel') ?? foreign.firstElementChild;
      label?.setAttribute('data-audit-html-label', '');
    }
    for (const label of this.querySelectorAll('text, [data-audit-html-label]')) {
      label.setAttribute('data-label-owner', 'edge');
      label.setAttribute('data-label-owner-id', ownerId);
    }
    if (this.querySelector('rect')) {
      this.setAttribute('data-label-container', `${ownerId}-label`);
    }
  });

  // Unified layout positions clusters and their members in sibling layers.
  // Preserve the painted transform while making the semantic boundary the
  // actual parent. Its own paint remains separate from each child node.
  const elementsById = new Map(
    data.nodes.map((node) => [node.id, svg.select<SVGGElement>(`#${node.domId}`).node()])
  );
  for (const node of data.nodes) {
    if (!node.parentId) {
      continue;
    }
    const element = elementsById.get(node.id);
    const boundary = elementsById.get(node.parentId);
    if (!element || !boundary || element.parentNode === boundary) {
      continue;
    }
    const current = element.getScreenCTM();
    const parent = boundary.getScreenCTM();
    if (!current || !parent) {
      throw new Error(`Usecase boundary ${node.parentId} has no rendered transform.`);
    }
    const local = parent.inverse().multiply(current);
    boundary.appendChild(element);
    element.setAttribute(
      'transform',
      `matrix(${local.a},${local.b},${local.c},${local.d},${local.e},${local.f})`
    );
  }
};

/**
 * Publishes the configured use-case fonts on the diagram root as the CSS custom properties that
 * `styles.ts` reads through `var(--mermaid-usecase-*, <fallback>)`.
 *
 * This has to be applied twice. The labels are measured while `render` runs, and the measured
 * width is frozen onto each label `foreignObject`; the fonts therefore have to be in force by
 * then. `setupViewPortForSVG` then runs `configureSvgSize`, which assigns the whole `style`
 * attribute (`max-width: …`) and so wipes the custom properties again. Without the second call
 * the finished diagram repaints every label in the fallback font — a different typeface from the
 * one it was measured in — and the wider glyphs spill past the fixed `foreignObject` width, where
 * they are clipped at the trailing edge.
 */
const applyUsecaseFonts = (svg: SVG, data: UsecaseLayoutData): void => {
  svg
    .style('--mermaid-usecase-actor-font-size', `${data.actorFontSize}px`)
    .style('--mermaid-usecase-actor-font-family', data.actorFontFamily)
    .style('--mermaid-usecase-actor-font-weight', data.actorFontWeight)
    .style('--mermaid-usecase-font-size', `${data.usecaseFontSize}px`)
    .style('--mermaid-usecase-font-family', data.usecaseFontFamily)
    .style('--mermaid-usecase-font-weight', data.usecaseFontWeight);
};

/**
 * Main draw function using unified rendering system
 */
const draw: DrawDefinition = async (_text, id, _version, diag) => {
  log.info('Drawing usecase diagram (unified)', id);
  const { layout } = getConfig();

  // The getData method provided in all supported diagrams is used to extract the data from the parsed structure
  // into the Layout data format
  const usecaseDb = diag.db as UsecaseDB;
  const data4Layout = usecaseDb.getData();
  const accessibleLabels = new Map(
    data4Layout.nodes.map((node) => [
      node.id,
      getAccessibleLabel(node.label ?? node.id, node.labelType),
    ])
  );
  const accessibleNames: UsecaseAccessibleNames = {
    nodes: new Map(
      data4Layout.nodes.map((node) => [
        node.id,
        node.isGroup
          ? getUsecaseBoundaryAccessibleName(node)
          : getUsecaseNodeAccessibleName(
              node.shape === 'note'
                ? { ...node, noteTargetLabel: accessibleLabels.get(node.noteTarget ?? '') }
                : node
            ),
      ])
    ),
    edges: new Map(
      data4Layout.edges.map((edge) => [
        edge.id,
        getUsecaseEdgeAccessibleName({
          ...edge,
          sourceLabel: accessibleLabels.get(edge.source) ?? edge.sourceLabel,
          targetLabel: accessibleLabels.get(edge.target) ?? edge.targetLabel,
        }),
      ])
    ),
  };
  const svg = getDiagramElement(id, data4Layout.config.securityLevel);

  data4Layout.layoutAlgorithm = getRegisteredLayoutAlgorithm(layout);
  prepareUsecaseLayoutData(data4Layout, id);

  // Set before `render` so the labels are measured in the fonts they will be painted in.
  applyUsecaseFonts(svg, data4Layout);

  await render(data4Layout, svg);
  repairUsecaseActorAttachments(svg, data4Layout);
  solidifyUsecaseLabelBodies(svg, data4Layout);
  padUsecaseHtmlLabelViewports(svg);
  annotateUsecaseElements(svg, data4Layout, accessibleNames);

  const padding = data4Layout.diagramPadding;
  utils.insertTitle(
    svg,
    'usecaseDiagramTitleText',
    0, // Default title top margin
    usecaseDb.getDiagramTitle?.() ?? ''
  );
  setupViewPortForSVG(svg, padding, 'usecaseDiagram', data4Layout.useMaxWidth);
  // Restore the fonts that `setupViewPortForSVG` just dropped from the `style` attribute.
  applyUsecaseFonts(svg, data4Layout);
  svg.style('background-color', data4Layout.config.themeVariables?.background ?? null);
  svg
    .selectAll('.usecaseDiagramTitleText')
    .attr('data-label-owner', 'title')
    .attr('data-label-owner-id', id);
};

export const renderer = { draw };
