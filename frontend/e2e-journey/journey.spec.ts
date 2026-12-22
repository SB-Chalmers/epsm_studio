// SPDX-License-Identifier: MIT
/**
 * The whole student journey on a running Studio, as a smoke test after a
 * deploy: sign in, create a project with a drawn building, make a
 * construction in the Material Database, set up a Compare study with both
 * engines, weather and that construction, run it on the workers, check every
 * result, and download the bundle, the CSV and the result files. The project
 * and construction it makes are deleted at the end, also when it fails
 * (set STUDIO_JOURNEY_KEEP=1 to keep them for a look). With
 * STUDIO_JOURNEY_SCREENSHOTS=<folder> it saves a screenshot of each step,
 * which is how the student guide's pictures are made.
 *
 * Sign-in: with STUDIO_STORAGE_STATE, a browser state saved after signing in
 * (SAML); otherwise the development sign-in (`/api/dev/sign-in`, development
 * and test servers only). See docs/deployment/journey-test.md.
 */
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
const screenshots = process.env.STUDIO_JOURNEY_SCREENSHOTS;
// The guide's pictures read better with plain names; both are deleted afterwards either way.
const projectName = screenshots ? 'Apartment block 1980' : `Journey check ${stamp}`;
const constructionName = screenshots ? 'Wall with 200 mm stone wool' : `Journey wall ${stamp}`;
const created: { project?: string; construction?: string } = {};

async function csrf(request: APIRequestContext): Promise<string> {
  const state = await request.storageState();
  const cookie = state.cookies.find(item => item.name === 'csrftoken')?.value;
  return cookie ?? ((await (await request.get('/api/csrf')).json()) as { csrfToken: string }).csrfToken;
}

async function shot(page: Page, name: string) {
  if (!screenshots) return;
  await mkdir(screenshots, { recursive: true });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: join(screenshots, `${name}.png`) });
}

async function signIn(page: Page) {
  if (!process.env.STUDIO_STORAGE_STATE) {
    const token = await csrf(page.request);
    const response = await page.request.post('/api/dev/sign-in', { data: { accountId: process.env.STUDIO_DEV_ACCOUNT ?? 'demo-alex' }, headers: { 'X-CSRFToken': token } });
    expect(response.ok(), 'The development sign-in answered. On staging and production, set STUDIO_STORAGE_STATE.').toBe(true);
  }
  const session = await (await page.request.get('/api/session')).json();
  expect(session, 'Signed in').not.toBeNull();
}

test.afterAll(async ({ browser }) => {
  if (process.env.STUDIO_JOURNEY_KEEP === '1') return;
  const context = await browser.newContext({ baseURL: test.info().project.use.baseURL, storageState: process.env.STUDIO_STORAGE_STATE || undefined, ignoreHTTPSErrors: process.env.STUDIO_INSECURE === '1' });
  const page = await context.newPage();
  if (!process.env.STUDIO_STORAGE_STATE) await signIn(page);
  // Django checks the Referer of an HTTPS request against the site, so send one, or the delete is refused.
  const headers = { 'X-CSRFToken': await csrf(page.request), Referer: `${test.info().project.use.baseURL}/` };
  if (created.project) expect((await page.request.delete(`/api/projects/${encodeURIComponent(created.project)}`, { headers })).status(), 'The project was deleted').toBe(204);
  if (created.construction) expect((await page.request.delete(`/api/constructions/${encodeURIComponent(created.construction)}`, { headers })).status(), 'The construction was deleted').toBe(204);
  await context.close();
});

test('a student goes from a drawn building to downloaded results', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await signIn(page);

  await test.step('create a project with a drawn building', async () => {
    await page.goto('/projects/new');
    await page.getByRole('button', { name: /Draw your own building/ }).click();
    await page.getByRole('button', { name: 'Hypothetical site', exact: true }).click();
    await page.getByLabel('Project name · required').fill(projectName);
    await shot(page, '01-new-project');
    await page.getByRole('button', { name: 'Create project and check buildings' }).click();
    await expect(page.getByRole('heading', { name: 'Buildings', exact: true })).toBeVisible();
    created.project = page.url().match(/\/projects\/([^/]+)\//)![1];
    await shot(page, '02-buildings');
    if (screenshots) {
      // For the guide only: the project page with its municipality, and the Reference data tab.
      await page.goto(`/projects/${created.project}`);
      await page.getByLabel(/Municipality/).scrollIntoViewIfNeeded();
      await expect(page.getByLabel(/Municipality/)).toBeVisible();
      await shot(page, 'project-municipality');
      await page.goto('/materials?tab=reference');
      await page.locator('.catalogue-card-button').first().click();
      await shot(page, 'reference-data');
    }
  });

  await test.step('make a construction in the Material Database', async () => {
    await page.goto('/materials?tab=construction');
    await page.getByLabel('Category').selectOption('External wall');
    // The list pages 25 records at a time: search narrows it to the walls in use.
    await page.getByLabel('Search the Material Database').fill('Multi-family building, Swedish era 3, as built');
    // A wall of the drawn building's own type and age (a 1980 multi-family
    // building), so the study's two versions differ only in that wall.
    await page.locator('.catalogue-card', { hasText: 'Used in: Multi-family building, Swedish era 3, as built' }).first().locator('.catalogue-card-button').click();
    await page.getByRole('link', { name: 'Copy and edit' }).click();
    await expect(page.getByText(/^U-value/)).toBeVisible();
    const before = await page.getByText(/^U-value/).textContent();
    // Thicken the insulation layer (the first layer if none is named as insulation).
    const layers = page.locator('.study-input', { has: page.getByLabel('Thickness (mm)') });
    const insulation = layers.filter({ has: page.locator('strong', { hasText: /wool|insulation|cellulose/i }) });
    const thickness = ((await insulation.count()) ? insulation : layers).first().getByLabel('Thickness (mm)');
    const value = Number(await thickness.inputValue());
    await thickness.fill(String(value + 100));
    await thickness.press('Enter');
    await expect(page.getByText(/^U-value/)).not.toHaveText(before!);
    await page.getByLabel('Name', { exact: true }).fill(constructionName);
    await shot(page, '03-construction');
    await page.getByRole('button', { name: 'Save construction' }).click();
    await expect(page).toHaveURL(/tab=mine/);
    created.construction = new URL(page.url()).searchParams.get('selected') ?? undefined;
    await expect(page.getByRole('heading', { name: constructionName })).toBeVisible();
  });

  await test.step('set up a Compare study', async () => {
    await page.goto(`/studies/new?project=${encodeURIComponent(created.project!)}&intent=compare`);
    await page.getByRole('button', { name: /Compare versions of a building/ }).click();
    await expect(page.getByRole('heading', { name: 'Your question' })).toBeVisible();
    await page.getByLabel('Study name').fill(screenshots ? 'Thicker wall insulation' : 'Journey check');
    await page.getByLabel('Study name').blur();
    await shot(page, '04-question');
    if (screenshots) {
      // For the guide only: Run and results lists what the study still needs.
      const question = page.url();
      await page.goto(question.replace(/\/question$/, '/results'));
      await expect(page.getByRole('button', { name: 'Run study' })).toBeDisabled();
      await shot(page, 'readiness');
      await page.goto(question);
    }
    await page.getByRole('button', { name: 'Continue to buildings' }).click();
    const building = page.getByRole('checkbox').first();
    await expect(building, 'The drawn building can join a study').toBeEnabled();
    await building.check();
    await shot(page, '05-buildings');
    await page.getByRole('button', { name: 'Continue to versions' }).click();
    await page.getByRole('checkbox', { name: new RegExp(constructionName) }).check();
    await expect(page.getByRole('status').filter({ hasText: '2 versions of each building' })).toBeVisible();
    await shot(page, '06-versions');
    await page.getByRole('button', { name: 'Continue to weather' }).click();
    await page.getByLabel('Weather year').selectOption(String(new Date().getFullYear() - 1));
    await shot(page, '07-weather');
    await page.getByRole('button', { name: 'Continue to simulation engines' }).click();
    await page.getByRole('checkbox', { name: /EnergyPlus/ }).check();
    await shot(page, '08-engines');
    await page.getByRole('button', { name: 'Continue to outputs' }).click();
    await page.getByRole('button', { name: 'Continue to download' }).click();
    await shot(page, '09-download');
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download study bundle' }).click();
    const bundle = JSON.parse(await readFile(await (await download).path(), 'utf8'));
    expect(bundle.workflow.engines).toEqual(['epsm_rc', 'energyplus']);
    expect(bundle.workflow.parameters).toEqual([expect.objectContaining({ binding: 'envelope.construction_set', kind: 'categorical', choices: [expect.objectContaining({ version_id: created.construction })] })]);
  });

  await test.step('run it and read every result', async () => {
    await page.getByRole('button', { name: /Continue to run and results/ }).click();
    await page.getByRole('button', { name: 'Run study' }).click();
    const status = page.getByRole('status').first();
    await expect(status).toHaveText(/^Finished\.|stopped|Failed|Cancelled/, { timeout: test.info().timeout - 120_000 });
    await expect(status, 'The run finished').toHaveText('Finished. All 4 cases ran.');
    const rows = page.locator('table.study-results tbody tr');
    await expect(rows).toHaveCount(4);
    await shot(page, '10-results');
    console.log((await rows.allInnerTexts()).map(row => row.replace(/\s+/g, ' ')).join('\n'));
    for (const row of await rows.all()) {
      await expect(row).not.toContainText(/Failed|Not run yet|Not a full year/);
      // Building, version and engine first, then one cell per output; an energy class cell may follow.
      const values = await row.locator('td').evaluateAll(cells => cells.slice(3).filter(cell => cell.dataset.label !== 'Energy class').map(cell => cell.textContent ?? ''));
      expect(values.length, 'Each row has a value per output').toBeGreaterThan(0);
      for (const value of values) expect(Number(value.replace(/[,\s]/g, '')), `${value} is a number`).toBeGreaterThanOrEqual(0);
    }
  });

  await test.step('download the results', async () => {
    const csv = await page.request.get((await page.getByRole('link', { name: 'Download results (CSV)' }).getAttribute('href'))!);
    expect(csv.status()).toBe(200);
    expect((await csv.text()).trim().split('\n')).toHaveLength(5);
    const files = await page.request.get((await page.getByRole('link', { name: 'Download result files' }).getAttribute('href'))!);
    expect(files.status()).toBe(200);
    expect((await files.body()).subarray(0, 2).toString()).toBe('PK');
  });

  expect(pageErrors, 'No uncaught browser errors').toEqual([]);
});
