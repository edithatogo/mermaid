import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { Diagram } from '../../Diagram.js';
import { reset, setSiteConfig } from '../../config.js';
import { CarepathDb } from './carepathDb.js';
import { createCarepathParser } from './parser/carepath.chevrotain.js';
import { renderer } from './carepathRenderer.js';

// Unit-level measurement seam only. Chromium qualification uses native getBBox.
const originalBox = Object.getOwnPropertyDescriptor(SVGElement.prototype, 'getBBox');
Object.defineProperty(SVGElement.prototype, 'getBBox', {
  configurable: true,
  value(this: SVGElement) {
    if (this.localName === 'text') {
      const lines = [...this.querySelectorAll('tspan')].map((line) => line.textContent ?? '');
      return {
        x: 0,
        y: -14,
        width: Math.max(0, ...lines.map((line) => line.length * 9)),
        height: Math.max(1, lines.length) * 20,
      };
    }
    return { x: 0, y: 0, width: 900, height: 500 };
  },
});
afterAll(() => {
  if (originalBox) {
    Object.defineProperty(SVGElement.prototype, 'getBBox', originalBox);
  } else {
    Reflect.deleteProperty(SVGElement.prototype, 'getBBox');
  }
});

beforeEach(() => {
  reset();
  setSiteConfig({ theme: 'default', look: 'classic', securityLevel: 'strict' });
  document.body.innerHTML =
    '<svg id="existing"><text>Keep this</text></svg><svg id="carepath-test"></svg>';
});

async function render(source: string) {
  const db = new CarepathDb();
  const parser = createCarepathParser(db);
  parser.parse(source);
  const fixture: Diagram = {
    db,
    parser,
    renderer,
    type: 'carepath',
    text: source,
    async render(id, version) {
      await renderer.draw(source, id, version, this);
    },
    getParser: () => parser,
    getType: () => 'carepath',
  };
  await fixture.render('carepath-test', '12.3.0');
  return document.getElementById('carepath-test')!;
}

describe('Carepath scoped SVG renderer', () => {
  it('measures multiline plain text, preserves labelled edges and leaves other SVGs unchanged', async () => {
    const svg = await render(
      'carepath\ntitle: "Supplied graph"\nstep a "A very long label\\nSecond line"\nstep b "<em>Literal text</em>"\na --> b "Next"'
    );
    expect(document.getElementById('existing')?.innerHTML).toBe('<text>Keep this</text>');
    expect(svg.querySelectorAll('.carepath-step')).toHaveLength(2);
    expect(svg.querySelectorAll('.carepath-edge')).toHaveLength(1);
    expect(svg.querySelectorAll('.carepath-edge-label')).toHaveLength(1);
    expect(svg.querySelectorAll('.carepath-title')).toHaveLength(1);
    expect(svg.querySelector('em')).toBeNull();
    expect(
      [...svg.querySelectorAll('text')].some((text) => text.textContent === '<em>Literal text</em>')
    ).toBe(true);
    const first = svg.querySelector('.carepath-step')!;
    expect(Number(first.querySelector('rect')?.getAttribute('width'))).toBeGreaterThan(
      'A very long label'.length * 9
    );
    expect(first.querySelectorAll('tspan')).toHaveLength(2);
    const path = svg.querySelector('.carepath-edge')!;
    expect(path.getAttribute('data-source')).toBe('a');
    expect(path.getAttribute('data-target')).toBe('b');
    expect(
      [...svg.querySelectorAll('.node')].map((node) => node.getAttribute('data-node-id'))
    ).toEqual(['a', 'b']);
    expect(svg.querySelectorAll('[data-label-container]')).toHaveLength(2);
    for (const container of svg.querySelectorAll('[data-label-container]')) {
      expect(container.closest('.node')).toBeNull();
      expect(container.querySelector('.carepath-box')).not.toBeNull();
      expect(container.querySelector('text[data-label-owner]')).not.toBeNull();
    }
    expect(path.getAttribute('marker-end')).toContain('carepath-test');
    expect(svg.getAttribute('viewBox')?.split(' ').map(Number).every(Number.isFinite)).toBe(true);
    expect(svg.querySelectorAll('.carepath-rough')).toHaveLength(0);
  });

  it('uses Rough.js outlines with visible measured fill containers for handDrawn', async () => {
    setSiteConfig({ theme: 'forest', look: 'handDrawn', handDrawnSeed: 7 });
    const source = 'carepath\nstep a "First"\nstep b "Second"\na --> b "Next"';
    const svg = await render(source);
    expect(svg.querySelectorAll('.carepath-rough')).toHaveLength(3);
    expect(svg.querySelectorAll('.carepath-box')).toHaveLength(3);
    expect(svg.querySelectorAll('.carepath-rough path')).toHaveLength(3);
    expect(svg.querySelector('.carepath-rough path')).not.toBeNull();
    const geometry = [...svg.querySelectorAll('.carepath-rough path')].map((path) =>
      path.getAttribute('d')
    );
    await render(source);
    expect(
      [...svg.querySelectorAll('.carepath-rough path')].map((path) => path.getAttribute('d'))
    ).toEqual(geometry);
    expect(svg.querySelectorAll('.carepath-step')).toHaveLength(2);
  });

  it('renders a header-only document with a finite positive viewport', async () => {
    const svg = await render('carepath');
    const box = svg.getAttribute('viewBox')!.split(' ').map(Number);
    expect(box.every(Number.isFinite)).toBe(true);
    expect(box[2]).toBeGreaterThan(0);
    expect(box[3]).toBeGreaterThan(0);
    expect(svg.querySelectorAll('.carepath-step, .carepath-edge')).toHaveLength(0);
  });
});
