import type { Diagnostic } from './gate.js';
import type { GeometrySample } from './browser-contracts.js';
import { createFillRegionAudit, polygonContains } from './geometry-core.js';

// WAI-ARIA defines role as an ordered token list. Preserve the required primary
// graphics role while allowing Mermaid's standards-defined document fallback.
export function hasGraphicsDocumentRole(role: string | null): boolean {
  return role !== null && /^[\t\n\f\r ]*graphics-document(?:[\t\n\f\r ]|$)/.test(role);
}

export interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}
export function parseColor(value: string): Rgba {
  if (value === 'none' || value === 'transparent') {
    return { r: 0, g: 0, b: 0, a: 0 };
  }
  const match = /^rgba?\(([^)]+)\)$/.exec(value.trim());
  if (!match) {
    throw new Error(`Unsupported computed color: ${value}`);
  }
  const components = match[1].split(/[\s,/]+/).filter(Boolean);
  if (components.length < 3 || components.length > 4) {
    throw new Error(`Invalid color: ${value}`);
  }
  const channel = (component: string) =>
    component.endsWith('%') ? Number.parseFloat(component) / 100 : Number(component) / 255;
  const alpha =
    components[3] === undefined
      ? 1
      : components[3].endsWith('%')
        ? Number.parseFloat(components[3]) / 100
        : Number(components[3]);
  const color = {
    r: channel(components[0]),
    g: channel(components[1]),
    b: channel(components[2]),
    a: alpha,
  };
  if (
    Object.values(color).some(
      (component) => !Number.isFinite(component) || component < 0 || component > 1
    )
  ) {
    throw new Error(`Out-of-range color: ${value}`);
  }
  return color;
}
export function composite(foreground: Rgba, background: Rgba): Rgba {
  const alpha = foreground.a + background.a * (1 - foreground.a);
  if (alpha === 0) {
    return { r: 0, g: 0, b: 0, a: 0 };
  }
  const channel = (key: 'r' | 'g' | 'b') =>
    (foreground[key] * foreground.a + background[key] * background.a * (1 - foreground.a)) / alpha;
  return { r: channel('r'), g: channel('g'), b: channel('b'), a: alpha };
}
export function relativeLuminance(color: Rgba): number {
  const linear = (channel: number) =>
    channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  return 0.2126 * linear(color.r) + 0.7152 * linear(color.g) + 0.0722 * linear(color.b);
}
export function contrastRatio(foreground: Rgba, background: Rgba): number {
  const one = relativeLuminance(foreground);
  const two = relativeLuminance(background);
  return (Math.max(one, two) + 0.05) / (Math.min(one, two) + 0.05);
}
export function auditContrast(sample: GeometrySample): {
  diagnostics: Diagnostic[];
  minimumRatio: number | null;
  labels: number;
} {
  const diagnostics: Diagnostic[] = [];
  const regions = createFillRegionAudit();
  const ratios: number[] = [];
  const opaqueCanvas = { r: 1, g: 1, b: 1, a: 1 };
  const canvas = composite(
    parseColor(sample.svgBackground),
    composite(parseColor(sample.pageBackground), opaqueCanvas)
  );
  for (const label of sample.labels) {
    if (!label.text.trim()) {
      continue;
    }
    try {
      let background = canvas;
      // DOM order follows painting order. Only fully containing outlines may provide a label background.
      const containing: { fill: string; opacity: number }[] = [];
      for (const node of [...sample.nodes, ...(sample.labelContainers ?? [])]) {
        if ('parts' in node && node.parts !== undefined) {
          for (const part of node.parts) {
            if (part.kind !== 'fill') {
              continue;
            }
            const coverage = regions.polygon(part, label.polygon);
            if (part.region && coverage.partial) {
              throw new Error(
                'A compound fill or its contour envelope only partly covers the measured label.'
              );
            }
            if (coverage.contained) {
              containing.push({ fill: part.color, opacity: part.opacity });
            }
          }
        } else if (polygonContains(node.polygon, label.polygon)) {
          containing.push({ fill: node.fill, opacity: node.opacity });
        }
      }
      for (const node of containing) {
        const fill = parseColor(node.fill);
        fill.a *= node.opacity;
        background = composite(fill, background);
      }
      for (const layer of label.htmlBackgrounds ?? []) {
        if (!polygonContains(layer.polygon, label.polygon)) {
          throw new Error('HTML background does not fully cover the measured label text.');
        }
        background = composite(parseColor(layer.color), background);
      }
      const fill = parseColor(label.fill);
      fill.a *= label.opacity;
      const foreground = composite(fill, background);
      const ratio = contrastRatio(foreground, background);
      ratios.push(ratio);
      const large =
        label.fontSize >= 24 || (label.fontWeight >= 700 && label.fontSize >= 18.6666666667);
      const required = large ? 3 : 4.5;
      if (ratio + 1e-6 < required) {
        diagnostics.push({
          code: 'TEXT_CONTRAST',
          message: `Label ${label.id} contrast ${ratio.toFixed(3)} is below ${required}:1.`,
          details: {
            label: label.id,
            text: label.text,
            ratio,
            required,
            foreground,
            background,
          },
        });
      }
    } catch (error) {
      diagnostics.push({
        code: 'UNSUPPORTED_CONTRAST',
        message: error instanceof Error ? error.message : String(error),
        details: { label: label.id },
      });
    }
  }
  if (ratios.length === 0) {
    diagnostics.push({
      code: 'NO_CONTRAST_SAMPLES',
      message: 'No nonempty text labels were measured.',
    });
  }
  return {
    diagnostics,
    minimumRatio: ratios.length ? Math.min(...ratios) : null,
    labels: ratios.length,
  };
}
