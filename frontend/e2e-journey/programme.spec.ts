// SPDX-License-Identifier: MIT
/**
 * The programme journey on a running Studio: a drawn building, an operating
 * programme of the student's own made in the Material Database (the homes'
 * programme with the heating turned down at night), a Compare study with that
 * programme as a version, a run on the workers, and results that name the
 * programme and differ from the building as it is. Same sign-in, clean-up and
 * settings as journey.spec.ts (docs/deployment/journey-test.md).
 */
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
const created: { project?: string; programme?: string } = {};
const programmeName = `Cooler nights ${stamp}`;
const screenshots = process.env.STUDIO_JOURNEY_SCREENSHOTS;

async function shot(page: Page, name: string) {
  if (!screenshots) return;
  await mkdir(screenshots, { recursive: true });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: join(screenshots, `${name}.png`) });
}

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

const number = (text: string) => Number(text.replace(/[\s,  ]/g, '').replace('−', '-'));

test.afterAll(async ({ browser }) => {
  if (process.env.STUDIO_JOURNEY_KEEP === '1' || !(created.project || created.programme)) return;
  const context = await browser.newContext({ baseURL: test.info().project.use.baseURL, storageState: process.env.STUDIO_STORAGE_STATE || undefined, ignoreHTTPSErrors: process.env.STUDIO_INSECURE === '1' });
  const page = await context.newPage();
  if (!process.env.STUDIO_STORAGE_STATE) await signIn(page);
  // Django checks the Referer of an HTTPS request against the site, so send one, or the delete is refused.
  const headers = { 'X-CSRFToken': await csrf(page.request), Referer: `${test.info().project.use.baseURL}/` };
  if (created.project) expect((await page.request.delete(`/api/projects/${encodeURIComponent(created.project)}`, { headers })).status(), 'The project was deleted').toBe(204);
  if (created.programme) expect((await page.request.delete(`/api/programmes/${encodeURIComponent(created.programme)}`, { headers })).status(), 'The programme was deleted').toBe(204);
  await context.close();
});

test('a student makes an operating programme and compares it', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await signIn(page);

  await test.step('create a project with a drawn building', async () => {
    await page.goto('/projects/new');
    await page.getByRole('button', { name: /Draw your own building/ }).click();
    await page.getByRole('button', { name: 'Hypothetical site', exact: true }).click();
    await page.getByLabel('Project name · required').fill(`Programme journey ${stamp}`);
    await page.getByRole('button', { name: 'Create project and check buildings' }).click();
    await expect(page.getByRole('heading', { name: 'Buildings', exact: true })).toBeVisible();
    created.project = page.url().match(/\/projects\/([^/]+)\//)![1];
  });

  await test.step('make a programme in the Material Database', async () => {
    await page.goto('/materials?tab=schedule');
    await page.getByRole('radio', { name: 'Multi-family building' }).click();
    await page.getByRole('link', { name: 'Copy and edit this programme' }).click();
    await expect(page.getByRole('table', { name: /A year of your programme/ })).toBeVisible();
    // Turn the heating down to 18 °C from midnight to six on weekdays, with the keyboard.
    await page.getByRole('radio', { name: 'Heating setpoint' }).click();
    for (let hour = 0; hour < 6; hour++) {
      const bar = page.getByRole('slider', { name: new RegExp(`^0${hour}:00 to`) });
      await bar.focus();
      for (let step = 0; step < 6; step++) await bar.press('ArrowDown');
      await expect(bar).toHaveAttribute('aria-valuetext', '18.0 °C');
    }
    await page.getByRole('button', { name: 'Copy to Saturday' }).click();
    await page.getByRole('button', { name: 'Copy to Sunday' }).click();
    const setpoint = page.getByRole('row', { name: /Mean heating setpoint/ });
    await expect(setpoint.getByRole('cell').first()).toHaveText('20.25 °C');
    await page.getByLabel('Name', { exact: true }).fill(programmeName);
    await shot(page, 'programme');
    await page.getByRole('button', { name: 'Save programme' }).click();
    await expect(page).toHaveURL(/tab=programmes/);
    created.programme = new URL(page.url()).searchParams.get('selected') ?? undefined;
    await expect(page.getByRole('heading', { name: programmeName })).toBeVisible();
  });

  await test.step('compare it with the building as it is', async () => {
    await page.goto(`/studies/new?project=${encodeURIComponent(created.project!)}&intent=compare`);
    await page.getByRole('button', { name: /Compare versions of a building/ }).click();
    await page.getByLabel('Study name').fill('Programme journey');
    await page.getByLabel('Study name').blur();
    await page.getByRole('button', { name: 'Continue to buildings' }).click();
    const building = page.getByRole('checkbox').first();
    await expect(building, 'The drawn building can join a study').toBeEnabled();
    await building.check();
    await page.getByRole('button', { name: 'Continue to versions' }).click();
    await page.getByRole('checkbox', { name: new RegExp(programmeName) }).check();
    await expect(page.getByRole('status').filter({ hasText: '2 versions of each building' })).toBeVisible();
    await page.getByRole('button', { name: 'Continue to weather' }).click();
    await page.getByLabel('Weather year').selectOption(String(new Date().getFullYear() - 1));
    await page.getByRole('button', { name: 'Continue to simulation engines' }).click();
    await page.getByRole('button', { name: 'Continue to outputs' }).click();
    await page.getByRole('button', { name: 'Continue to download' }).click();
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download study bundle' }).click();
    const bundle = JSON.parse(await readFile(await (await download).path(), 'utf8'));
    expect(bundle.workflow.parameters).toEqual([expect.objectContaining({ binding: 'operation', kind: 'categorical' })]);
    expect(bundle.workflow.parameters[0].choices[0].occupancy_fraction.source).toBe(`Studio programme ${created.programme}`);
  });

  await test.step('run it and read the results', async () => {
    await page.getByRole('button', { name: /Continue to run and results/ }).click();
    await page.getByRole('button', { name: 'Run study' }).click();
    const status = page.getByRole('status').first();
    await expect(status).toHaveText(/^Finished\.|stopped|Failed|Cancelled/, { timeout: test.info().timeout - 120_000 });
    await expect(status, 'The run finished').toHaveText('Finished. All 2 cases ran.');
    const rows = page.locator('table.study-results tbody tr');
    await expect(rows).toHaveCount(2);
    await shot(page, 'programme-results');
    console.log((await rows.allInnerTexts()).map(row => row.replace(/\s+/g, ' ')).join('\n'));
    await expect(rows.nth(1).locator('td[data-label="Version"]')).toHaveText(programmeName);
    const first = async (row: number) => number((await rows.nth(row).locator('td').nth(3).textContent()) ?? '');
    expect(await first(1), 'Cooler nights need less heat').toBeLessThan(await first(0));
  });

  expect(pageErrors, 'No uncaught browser errors').toEqual([]);
});
