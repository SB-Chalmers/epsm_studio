// SPDX-License-Identifier: MIT
/**
 * The renovation-package journey on a running Studio: a drawn building,
 * a "Compare renovation packages" study with one of EPSM Data's ready-made
 * packages and a staged package of the student's own (Envelope now, heat pump
 * ten years later), a run on the workers, and results that show energy,
 * climate impact, cost and payback for every package and stage. A value EPSM
 * could not count must read "Not known" in the table and be empty in the CSV,
 * never 0. Same sign-in, clean-up and settings as journey.spec.ts
 * (docs/deployment/journey-test.md).
 */
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
const created: { project?: string } = {};
const STAGED = 'Envelope now, heat pump later';
const screenshots = process.env.STUDIO_JOURNEY_SCREENSHOTS;

async function shot(page: Page, name: string) {
  if (!screenshots) return;
  await mkdir(screenshots, { recursive: true });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: join(screenshots, `${name}.png`) });
}

/** Table column → CSV column (PortfolioResults names), for the checked values. */
const COLUMNS: Record<string, string> = {
  'Delivered energy, kWh/m² a year': 'delivered_kwh_m2',
  'Climate impact, kg CO₂e': 'carbon_total_kgco2e',
  'Investment': 'investment',
  'Global cost': 'global_cost',
  'Payback, years': 'cost_payback_years',
  'Climate payback, years': 'carbon_payback_years',
};

async function csrf(request: APIRequestContext): Promise<string> {
  const state = await request.storageState();
  const cookie = state.cookies.find(item => item.name === 'csrftoken')?.value;
  return cookie ?? ((await (await request.get('/api/csrf')).json()) as { csrfToken: string }).csrfToken;
}

async function signIn(page: Page) {
  if (!process.env.STUDIO_STORAGE_STATE) {
    const token = await csrf(page.request);
    const response = await page.request.post('/api/dev/sign-in', { data: { accountId: process.env.STUDIO_DEV_ACCOUNT ?? 'demo-alex' }, headers: { 'X-CSRFToken': token } });
    expect(response.ok(), 'The development sign-in answered. On staging and production, set STUDIO_STORAGE_STATE.').toBe(true);
  }
  expect(await (await page.request.get('/api/session')).json(), 'Signed in').not.toBeNull();
}

/** Split one CSV line, with quoted fields. */
function cells(line: string): string[] {
  const out: string[] = [];
  let field = '', quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') { field += '"'; i++; } else if (c === '"') quoted = false; else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { out.push(field); field = ''; } else field += c;
  }
  return [...out, field];
}

const number = (text: string) => Number(text.replace(/[\s,  ]/g, '').replace('−', '-'));

test.afterAll(async ({ browser }) => {
  if (process.env.STUDIO_JOURNEY_KEEP === '1' || !created.project) return;
  const context = await browser.newContext({ baseURL: test.info().project.use.baseURL, storageState: process.env.STUDIO_STORAGE_STATE || undefined, ignoreHTTPSErrors: process.env.STUDIO_INSECURE === '1' });
  const page = await context.newPage();
  if (!process.env.STUDIO_STORAGE_STATE) await signIn(page);
  // Django checks the Referer of an HTTPS request against the site, so send one, or the delete is refused.
  const response = await page.request.delete(`/api/projects/${encodeURIComponent(created.project)}`, { headers: { 'X-CSRFToken': await csrf(page.request), Referer: `${test.info().project.use.baseURL}/` } });
  expect(response.status(), 'The project was deleted').toBe(204);
  await context.close();
});

test('a student compares a ready-made and a staged renovation package', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await signIn(page);

  await test.step('create a project with a drawn building', async () => {
    await page.goto('/projects/new');
    await page.getByRole('button', { name: /Draw your own building/ }).click();
    await page.getByRole('button', { name: 'Hypothetical site', exact: true }).click();
    await page.getByLabel('Project name · required').fill(screenshots ? 'Apartment block 1980, renovation' : `Package journey ${stamp}`);
    await page.getByRole('button', { name: 'Create project and check buildings' }).click();
    await expect(page.getByRole('heading', { name: 'Buildings', exact: true })).toBeVisible();
    created.project = page.url().match(/\/projects\/([^/]+)\//)![1];
  });

  await test.step('choose a ready-made package and a staged one', async () => {
    await page.goto(`/studies/new?project=${encodeURIComponent(created.project!)}&intent=compare`);
    await page.getByRole('button', { name: /Compare renovation packages/ }).click();
    await expect(page.getByRole('heading', { name: 'Your question' })).toBeVisible();
    await page.getByLabel('Study name').fill(screenshots ? 'Which package pays off?' : 'Package journey');
    await page.getByLabel('Study name').blur();
    await page.getByRole('button', { name: 'Continue to buildings' }).click();
    const building = page.getByRole('checkbox').first();
    await expect(building, 'The drawn building can join a study').toBeEnabled();
    await building.check();
    await page.getByRole('button', { name: 'Continue to renovation packages' }).click();
    await page.getByRole('checkbox', { name: /^Envelope\b/ }).check();
    await page.getByRole('button', { name: 'Renovate in stages' }).click();
    await page.getByLabel('Package name').fill(STAGED);
    await page.getByLabel('Stage 1').selectOption({ label: 'Envelope' });
    await page.getByLabel('Stage 2').selectOption({ label: 'Heat pump' });
    await page.getByRole('button', { name: 'Add package' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'with 2 packages' })).toBeVisible();
    await shot(page, 'packages');
    await page.getByRole('button', { name: 'Continue to weather' }).click();
    await page.getByLabel('Weather year').selectOption(String(new Date().getFullYear() - 1));
    await page.getByRole('button', { name: 'Continue to simulation engines' }).click();
    await page.getByRole('button', { name: 'Continue to download' }).click();
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download study bundle' }).click();
    const bundle = JSON.parse(await readFile(await (await download).path(), 'utf8'));
    const year = new Date().getFullYear() + 1;
    expect(bundle.workflow.renovation).toEqual({
      packages: [
        { kind: 'standard', package_id: 'envelope' },
        { kind: 'staged', name: STAGED, stages: [
          { year, package: { kind: 'standard', package_id: 'envelope' } },
          { year: year + 10, package: { kind: 'standard', package_id: 'heat_pump' } },
        ] },
      ],
      period_years: 50,
      discount_rate: 0.03,
    });
  });

  await test.step('run it and read every package and stage', async () => {
    await page.getByRole('button', { name: /Continue to run and results/ }).click();
    await page.getByRole('button', { name: 'Run study' }).click();
    const status = page.getByRole('status').first();
    await expect(status).toHaveText(/^Finished\.|stopped|Failed|Cancelled/, { timeout: test.info().timeout - 120_000 });
    await expect(status, 'The run finished').toHaveText('Finished. Every package ran.');

    const table = page.locator('table.study-results');
    const headers = (await table.locator('thead th').allInnerTexts()).map(text => text.trim());
    const rows = table.locator('tbody tr');
    // The building as it is, Envelope, and the two stages of the staged package.
    await expect(rows).toHaveCount(4);
    if (screenshots) await table.scrollIntoViewIfNeeded();
    await shot(page, 'package-results');
    const texts = (await rows.allInnerTexts()).map(row => row.replace(/\s+/g, ' '));
    console.log(texts.join('\n'));
    expect(texts[0]).toContain('Baseline');
    expect(texts.filter(text => text.includes(STAGED))).toHaveLength(2);
    for (const text of texts) expect(text).not.toMatch(/Failed|Not run yet|\bNaN\b|undefined/);

    // Every value is a number or "Not known" (a dash marks no comparison for
    // the building as it is); the CSV says the same: empty where unknown.
    const workbook = (await page.getByRole('link', { name: 'Download Excel' }).getAttribute('href'))!;
    expect((await page.request.get(workbook)).status()).toBe(200);
    const csv = await page.request.get(workbook.replace(/xlsx$/, 'csv'));
    expect(csv.status()).toBe(200);
    const [head, ...lines] = (await csv.text()).trim().split(/\r?\n/).map(cells);
    expect(lines, 'One CSV line per table row').toHaveLength(4);
    const known: Record<string, number> = {};
    for (const [title, field] of Object.entries(COLUMNS)) {
      const column = headers.findIndex(header => header.startsWith(title));
      expect(column, `The results have a "${title}" column`).toBeGreaterThanOrEqual(0);
      const at = head.indexOf(field);
      expect(at, `The CSV has ${field}`).toBeGreaterThanOrEqual(0);
      known[title] = 0;
      for (const [index, row] of (await rows.all()).entries()) {
        const shown = (await row.locator('td').nth(column).innerText()).trim();
        const raw = lines[index][at];
        if (shown === '–') { expect(index === 0 || !/payback|saving/i.test(title), `${title}: a dash only for the building as it is`).toBe(true); continue; }
        if (raw === '' || raw === undefined) {
          // An empty payback with a known outlay and saving never pays back within the period.
          const allowed = /payback/i.test(title) ? ['Not known', 'Never pays back'] : ['Not known'];
          expect(allowed, `${title}, row ${index + 1}: unknown reads "Not known" (or "Never pays back")`).toContain(shown);
        } else {
          expect(shown, `${title}, row ${index + 1}: a known value is shown`).not.toBe('Not known');
          expect(number(shown), `${title}, row ${index + 1}: ${shown} matches ${raw}`).toBeCloseTo(Number(raw), Math.max(0, 1 - Math.floor(Math.log10(Math.abs(Number(raw)) || 1))) - 1);
          known[title] += 1;
        }
      }
    }
    for (const title of ['Delivered energy, kWh/m² a year', 'Climate impact, kg CO₂e', 'Investment', 'Global cost']) {
      expect(known[title], `${title} is known for at least one package`).toBeGreaterThan(0);
    }
  });

  expect(pageErrors, 'No uncaught browser errors').toEqual([]);
});
