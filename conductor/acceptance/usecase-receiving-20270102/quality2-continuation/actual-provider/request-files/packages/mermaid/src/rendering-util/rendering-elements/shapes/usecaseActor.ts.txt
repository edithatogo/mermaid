import rough from 'roughjs';
import type { D3Selection } from '../../../types.js';
import type { Node } from '../../types.js';
import { userNodeOverrides } from './handDrawnShapeStyles.js';
import type { ActorGlyphRenderer } from '../../../diagrams/usecase/usecasePaintGeometry.js';

export type UsecaseActorVariant = 'normal' | 'hollow' | 'awesome' | 'icon';

export type UsecaseActorNode = Node & {
  labelType?: 'text' | 'markdown';
  actorType?: UsecaseActorVariant;
  icon?: string;
  business?: boolean;
  stereotype?: string;
  accessibleName?: string;
};

export const appendActorPath = (
  group: D3Selection<SVGGElement>,
  node: UsecaseActorNode,
  pathData: string,
  className: string,
  hollow = false
) => {
  if (node.look === 'handDrawn') {
    // @ts-expect-error roughjs accepts the underlying SVG group through a D3 selection at runtime.
    const rc = rough.svg(group);
    const path = rc.path(
      pathData,
      userNodeOverrides(node, { fillStyle: 'solid', ...(hollow ? { fill: 'none' } : {}) })
    );
    return group.insert(() => path, ':first-child').attr('class', className);
  }

  const path = group.append('path').attr('class', className).attr('d', pathData);
  if (hollow) {
    path.attr('fill', 'none');
  }
  return path;
};

export const appendActorCircle = (
  group: D3Selection<SVGGElement>,
  node: UsecaseActorNode,
  cx: number,
  cy: number,
  radius: number,
  className: string,
  hollow = false
) => {
  if (node.look === 'handDrawn') {
    // @ts-expect-error roughjs accepts the underlying SVG group through a D3 selection at runtime.
    const rc = rough.svg(group);
    const circle = rc.circle(
      cx,
      cy,
      radius * 2,
      userNodeOverrides(node, { fillStyle: 'solid', ...(hollow ? { fill: 'none' } : {}) })
    );
    return group.insert(() => circle, ':first-child').attr('class', className);
  }

  const circle = group
    .append('circle')
    .attr('class', className)
    .attr('cx', cx)
    .attr('cy', cy)
    .attr('r', radius);
  if (hollow) {
    circle.attr('fill', 'none');
  }
  return circle;
};

export async function renderUsecaseActor<T extends SVGGraphicsElement>(
  parent: D3Selection<T>,
  node: UsecaseActorNode,
  variant: UsecaseActorVariant,
  drawGlyph: ActorGlyphRenderer
): Promise<D3Selection<SVGGElement>> {
  const { renderUsecaseActor: renderActor } = await import(
    '../../../diagrams/usecase/usecasePaintGeometry.js'
  );
  return renderActor(parent, node, variant, drawGlyph);
}

const STICK_FIGURE_PATH = [
  'M 0 -12',
  'C 6.627 -12 12 -17.373 12 -24',
  'C 12 -30.627 6.627 -36 0 -36',
  'C -6.627 -36 -12 -30.627 -12 -24',
  'C -12 -17.373 -6.627 -12 0 -12 Z',
  'M 0 -12 V 8',
  'M -17 -5 H 17',
  'M 0 8 L -15 28',
  'M 0 8 L 15 28',
].join(' ');

export async function usecaseActor<T extends SVGGraphicsElement>(
  parent: D3Selection<T>,
  node: Node
): Promise<D3Selection<SVGGElement>> {
  return renderUsecaseActor(parent, node as UsecaseActorNode, 'normal', (group, actorNode) => {
    appendActorPath(group, actorNode, STICK_FIGURE_PATH, 'usecase-actor-stick');
  });
}
