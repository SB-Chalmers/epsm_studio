// SPDX-License-Identifier: MIT
/**
 * The full-journey smoke test (e2e-journey/) against a running Studio:
 *   STUDIO_URL=https://epsm.chalmers.se STUDIO_STORAGE_STATE=signed-in.json npx playwright test -c playwright.journey.config.ts
 * See docs/deployment/journey-test.md.
 */
import { defineConfig, devices } from '@playwright/test';

const url = process.env.STUDIO_URL;
if (!url) throw new Error('Set STUDIO_URL to the Studio to check, for example https://epsm.chalmers.se.');

export default defineConfig({
  testDir: './e2e-journey',
  outputDir: 'test-results/journey',
  workers: 1,
  retries: 0,
  timeout: Number(process.env.STUDIO_JOURNEY_MINUTES ?? 30) * 60_000,
  expect: { timeout: 15_000 },
  reporter: [['list']],
  use: {
    baseURL: url,
    storageState: process.env.STUDIO_STORAGE_STATE || undefined,
    ignoreHTTPSErrors: process.env.STUDIO_INSECURE === '1',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  // Screenshots for the guides are taken at twice the pixel density.
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], ...(process.env.STUDIO_JOURNEY_SCREENSHOTS ? { deviceScaleFactor: 2 } : {}) } }],
});
