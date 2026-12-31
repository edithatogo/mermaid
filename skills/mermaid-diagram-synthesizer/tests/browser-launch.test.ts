import { chromium } from '@playwright/test';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { launchBrowser } from '../scripts/lib/browser-core.js';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

// Inspect the Playwright launch boundary without claiming that a browser ran.
// The live Chromium suite remains responsible for real browser verification.
describe('shared browser selection', () => {
  it.each([
    [
      'canonical takes precedence',
      '/canonical/chromium',
      '/legacy/chromium',
      '/canonical/chromium',
    ],
    ['legacy override', '', '/legacy/chromium', '/legacy/chromium'],
    ['Playwright managed browser', '', '', undefined],
  ])('%s', async (_name, canonical, legacy, executablePath) => {
    vi.stubEnv('PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH', canonical);
    vi.stubEnv('CHROMIUM_EXECUTABLE_PATH', legacy);
    const launch = vi.spyOn(chromium, 'launch').mockRejectedValue(new Error('launch observed'));
    await expect(launchBrowser()).rejects.toThrow('launch observed');
    expect(launch).toHaveBeenCalledExactlyOnceWith({
      headless: true,
      executablePath,
      timeout: 30000,
    });
  });

  it('bounds the probe launch and propagates an invalid explicit override without fallback', async () => {
    vi.stubEnv('PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH', '/missing/chromium');
    vi.stubEnv('CHROMIUM_EXECUTABLE_PATH', '/legacy/chromium');
    const launch = vi.spyOn(chromium, 'launch').mockRejectedValue(new Error('missing executable'));
    await expect(launchBrowser(5000)).rejects.toThrow('missing executable');
    expect(launch).toHaveBeenCalledExactlyOnceWith({
      headless: true,
      executablePath: '/missing/chromium',
      timeout: 5000,
    });
  });
});
