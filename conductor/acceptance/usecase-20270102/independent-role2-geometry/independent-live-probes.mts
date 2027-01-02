import { writeFile } from 'node:fs/promises';
import {
  createBrowserServer,
  launchBrowser,
  sampleGeometry,
} from '/workspace/scratch/275e81ef0fff/mermaid/skills/mermaid-diagram-synthesizer/scripts/lib/browser-core.ts';
import { auditGeometry } from '/workspace/scratch/275e81ef0fff/mermaid/skills/mermaid-diagram-synthesizer/scripts/lib/geometry-core.ts';
import { auditContrast } from '/workspace/scratch/275e81ef0fff/mermaid/skills/mermaid-diagram-synthesizer/scripts/lib/quality-core.ts';

const glyph =
  'M 50 35 C 63 35 63 15 50 15 C 37 15 37 35 50 35 Z M 50 35 L 50 65 M 33 44 H 67 M 50 65 L 35 85 M 50 65 L 65 85';
const shiftedGlyph =
  'M 150 35 C 163 35 163 15 150 15 C 137 15 137 35 150 35 Z M 150 35 L 150 65 M 133 44 H 167 M 150 65 L 135 85 M 150 65 L 165 85';
const fixture = {
  id: 'independent-actor-contract',
  source: 'independent bounded contract check',
  minNodes: 2,
  minLabels: 2,
  minEdges: 1,
  expectedLabels: ['Actor', 'Task'],
};
function drawing(extraStyle = '', label = 'Actor') {
  return `<svg id="root" xmlns="http://www.w3.org/2000/svg" width="240" height="140" viewBox="0 0 240 140" style="background:white;font:16px Arial;fill:black">
    <g class="node" data-node-id="actor" data-geometry="composite">
      <rect x="20" y="5" width="60" height="115" opacity="0"/>
      <path id="actor-paint" d="${glyph}" style="${extraStyle}" fill="white" stroke="black" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
      <text data-label-placement="external" x="50" y="108" text-anchor="middle">${label}</text>
    </g>
    <g class="node" data-node-id="task"><rect x="150" y="35" width="70" height="45" fill="white" stroke="black"/><text x="168" y="62">Task</text></g>
    <path id="association" data-source="actor" data-target="task" d="M 51 55 L 150 55" fill="none" stroke="black"/>
  </svg>`;
}
const root = '/workspace/scratch/275e81ef0fff/mermaid/skills/mermaid-diagram-synthesizer';
const server = await createBrowserServer(root);
await server.listen();
const address = server.httpServer?.address();
if (!address || typeof address === 'string') {
  throw new Error('Missing live server');
}
const browser = await launchBrowser();
const page = await browser.newPage();
const results: unknown[] = [];
try {
  await page.goto(`http://127.0.0.1:${address.port}/__conductor__/index.html`);
  for (const [name, markup] of [
    ['control', drawing()],
    ['css-d-shifts-visible-composite-100px', drawing(`d:path('${shiftedGlyph}')`)],
    ['svg-label-tspan-color-override', drawing('', '<tspan fill="white">Actor</tspan>')],
  ]) {
    await page.locator('#fixture').evaluate((element, svg) => {
      element.innerHTML = svg;
    }, markup);
    const sample = await sampleGeometry(page);
    const live = await page.evaluate(() => {
      const path = document.querySelector<SVGPathElement>('#actor-paint')!;
      const bounds = path.getBoundingClientRect();
      const svgBox = path.getBBox();
      const start = path.getPointAtLength(0);
      const span = document.querySelector('tspan');
      return {
        computedD: getComputedStyle(path).d,
        screenBounds: {
          minX: bounds.left,
          minY: bounds.top,
          maxX: bounds.right,
          maxY: bounds.bottom,
        },
        localBounds: { x: svgBox.x, y: svgBox.y, width: svgBox.width, height: svgBox.height },
        livePathStart: { x: start.x, y: start.y },
        labelTspanFill: span ? getComputedStyle(span).fill : null,
      };
    });
    results.push({
      name,
      live,
      sampledActorBounds: sample.nodes[0].bounds,
      sampledLabel: sample.labels[0],
      unsupported: sample.unsupported,
      geometryDiagnostics: auditGeometry(sample, fixture),
      contrast: auditContrast(sample),
    });
  }
  await writeFile(
    '/workspace/scratch/275e81ef0fff/acceptance-review/independent-live-probes.json',
    JSON.stringify({ browserVersion: browser.version(), results }, null, 2) + '\n'
  );
  process.stdout.write(
    JSON.stringify(
      results.map((item: any) => ({
        name: item.name,
        live: item.live,
        sampledActorBounds: item.sampledActorBounds,
        unsupported: item.unsupported,
        geometryDiagnostics: item.geometryDiagnostics,
        contrastDiagnostics: item.contrast.diagnostics,
      })),
      null,
      2
    ) + '\n'
  );
} finally {
  await browser.close();
  await server.close();
}
