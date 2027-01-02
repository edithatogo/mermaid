import { createHash, randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Page } from '@playwright/test';
import type { GeometrySample } from './browser-contracts.js';
import { safeOutputWithinRoot, writeJson } from './gate.js';

interface CapturedFile {
  path: string;
  sha256: string;
  bytes: number;
}

export interface BrowserCapture {
  manifestPath: string;
  input: {
    fixture: string;
    source: string;
    look: string;
    theme: string;
    handDrawnSeed: number;
  };
  svg: CapturedFile;
  sample?: CapturedFile;
}

/** Each gate invocation owns a new directory, preserving prior failed renders. */
export function browserEvidenceDirectory(gate: 'quality' | 'geometry'): string {
  return `conductor/.runtime/browser-evidence/${gate}-${randomUUID()}`;
}

async function retainBytes(root: string, relative: string, content: string): Promise<CapturedFile> {
  const filename = await safeOutputWithinRoot(root, relative);
  const bytes = Buffer.from(content, 'utf8');
  await mkdir(path.dirname(filename), { recursive: true });
  // Unique invocation and cell paths must never replace a previous capture.
  await writeFile(await safeOutputWithinRoot(root, relative), bytes, { flag: 'wx' });
  return {
    path: relative,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    bytes: bytes.length,
  };
}

/** Save the observed DOM before sampling so a sampling failure keeps its SVG. */
export async function retainBrowserRender(
  root: string,
  page: Page,
  prefix: string,
  input: BrowserCapture['input']
): Promise<BrowserCapture> {
  const svg = await page.evaluate(() => {
    const element = document.querySelector('#fixture > svg');
    if (!(element instanceof SVGSVGElement)) {
      throw new Error('Missing SVG for browser evidence.');
    }
    return element.outerHTML;
  });
  const capture: BrowserCapture = {
    manifestPath: `${prefix}.capture.json`,
    input,
    svg: await retainBytes(root, `${prefix}.svg`, svg),
  };
  await writeJson(await safeOutputWithinRoot(root, capture.manifestPath), capture);
  return capture;
}

/** Retain the exact returned sample before any acceptance predicate evaluates it. */
export async function retainBrowserSample(
  root: string,
  capture: BrowserCapture,
  sample: GeometrySample
): Promise<void> {
  const relative = capture.manifestPath.replace(/\.capture\.json$/, '.sample.json');
  capture.sample = await retainBytes(root, relative, `${JSON.stringify(sample)}\n`);
  await writeJson(await safeOutputWithinRoot(root, capture.manifestPath), capture);
}
