// SPDX-License-Identifier: MIT
/**
 * The whole student journey on a running Studio, as a smoke test after a
 * deploy: sign in, create a project with a drawn building, make a
 * construction in the Material Database, set up a Compare study with both
 * engines, weather and that construction, run it on the workers, check every
 * result, and download the bundle, the CSV and the result files. The project
 * and construction it makes are deleted at the end, also when it fails
 * (set STUDIO_JOURNEY_KEEP=1 to keep them for a look).
 *
 * Sign-in: with STUDIO_STORAGE_STATE, a browser state saved after signing in
 * (SAML); otherwise the development sign-in (`/api/dev/sign-in`, development
 * and test servers only). See docs/deployment/journey-test.md.
 */
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
const projectName = `Journey check ${stamp}`;
const constructionName = `Journey wall ${stamp}`;
const created: { project?: string; construction?: string } = {};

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
  const session = await (await page.request.get('/api/session')).json();
  expect(session, 'Signed in').not.toBeNull();
}

test.afterAll(async ({ browser }) => {
  if (process.env.STUDIO_JOURNEY_KEEP === '1') return;
  const context = await browser.newContext({ baseURL: test.info().project.use.baseURL, storageState: process.env.STUDIO_STORAGE_STATE || undefined, ignoreHTTPSErrors: process.env.STUDIO_INSECURE === '1' });
  const page = await context.newPage();
  if (!process.env.STUDIO_STORAGE_STATE) await signIn(page);
  const headers = { 'X-CSRFToken': await csrf(page.request) };
  if (created.project) await page.request.delete(`/api/projects/${encodeURIComponent(created.project)}`, { headers });
  if (created.construction) await page.request.delete(`/api/constructions/${encodeURIComponent(created.construction)}`, { headers });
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
    await page.getByRole('button', { name: 'Create project and check buildings' }).click();
    await expect(page.getByRole('heading', { name: 'Buildings', exact: true })).toBeVisible();
    created.project = page.url().match(/\/projects\/([^/]+)\//)![1];
  });

  await test.step('make a construction in the Material Database', async () => {
    await page.goto('/materials?tab=construction');
    await page.getByLabel('Category').selectOption('External wall');
    await page.locator('tbody .table-link').first().click();
    await page.getByRole('link', { name: 'Copy and edit' }).click();
    await expect(page.getByText(/^U-value/)).toBeVisible();
    const before = await page.getByText(/^U-value/).textContent();
    const thickness = page.getByLabel('Thickness (mm)').first();
    const value = Number(await thickness.inputValue());
    await thickness.fill(String(value + 100));
    await thickness.press('Enter');
    await expect(page.getByText(/^U-value/)).not.toHaveText(before!);
    await page.getByLabel('Name', { exact: true }).fill(constructionName);
    await page.getByRole('button', { name: 'Save construction' }).click();
    await expect(page).toHaveURL(/tab=mine/);
    created.construction = new URL(page.url()).searchParams.get('selected') ?? undefined;
    await expect(page.getByRole('heading', { name: constructionName })).toBeVisible();
  });

  await test.step('set up a Compare study', async () => {
    await page.goto(`/studies/new?project=${encodeURIComponent(created.project!)}&intent=compare`);
    await page.getByRole('button', { name: /Compare versions of a building/ }).click();
    await expect(page.getByRole('heading', { name: 'Your question' })).toBeVisible();
    await page.getByLabel('Study name').fill('Journey check');
    await page.getByLabel('Study name').blur();
    await page.getByRole('button', { name: 'Continue to buildings' }).click();
    const building = page.getByRole('checkbox').first();
    await expect(building, 'The drawn building can join a study').toBeEnabled();
    await building.check();
    await page.getByRole('button', { name: 'Continue to versions' }).click();
    await page.getByRole('checkbox', { name: new RegExp(constructionName) }).check();
    await expect(page.getByRole('status').filter({ hasText: '2 versions of each building' })).toBeVisible();
    await page.getByRole('button', { name: 'Continue to weather' }).click();
    await page.getByLabel('Weather year').selectOption(String(new Date().getFullYear() - 1));
    await page.getByRole('button', { name: 'Continue to simulation engines' }).click();
    await page.getByRole('checkbox', { name: /EnergyPlus/ }).check();
    await page.getByRole('button', { name: 'Continue to outputs' }).click();
    await page.getByRole('button', { name: 'Continue to download' }).click();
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
    console.log((await rows.allInnerTexts()).map(row => row.replace(/\s+/g, ' ')).join('\n'));
    for (const row of await rows.all()) {
      await expect(row).not.toContainText(/Failed|Not run yet|Not a full year/);
      const values = await row.locator('td').evaluateAll(cells => cells.slice(3).map(cell => cell.textContent ?? ''));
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
