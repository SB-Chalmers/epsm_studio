// SPDX-License-Identifier: MIT
import { expect, test, type Page } from '@playwright/test';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { installHistoricalRecords } from './legacyHistory';

const projectId = 'demo-alex-landala';
const recipes = [
  { id: 'performance', intent: 'Assess', title: 'Assess performance' },
  { id: 'alternatives', intent: 'Compare', title: 'Compare alternatives' },
  { id: 'effects', intent: 'Explore', title: 'Explore input effects' },
  { id: 'uncertainty', intent: 'Explore', title: 'Explore input uncertainty' },
  { id: 'weather', intent: 'Compare', title: 'Compare weather conditions' },
  { id: 'engines', intent: 'Compare', title: 'Compare engines' },
] as const;

test.beforeEach(async ({ page }) => {
  await page.route('https://**/*', route => route.abort());
  await page.goto('/login');
  await page.getByRole('button', { name: 'Login with Chalmers CID', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Welcome back, Alex.', exact: true })).toBeVisible();
});

async function captureStudyScreens(page: Page, label: string) {
  await mkdir('test-results/screenshots', { recursive: true });
  for (const [size, width, height] of [['desktop', 1440, 1000], ['mobile', 390, 844]] as const) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur(); window.scrollTo(0, 0); });
    await page.screenshot({ path: `test-results/screenshots/feature-${label}-${size}.png`, fullPage: true, animations: 'disabled' });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
}

async function startRecipe(page: Page, recipe: typeof recipes[number]) {
  await page.goto(`/projects/${projectId}/studies/new`);
  await page.getByRole('radio', { name: new RegExp(`^${recipe.intent}`) }).check();
  if (recipe.id === 'alternatives') await captureStudyScreens(page, 'study-recipes');
  await page.getByRole('button', { name: `Start ${recipe.title}`, exact: true }).click();
  await expect(page).toHaveURL(/\/studies\/study-[^/]+\/setup$/);
  await expect(page.getByRole('heading', { name: recipe.title, exact: true })).toBeVisible();
}

async function saveDraft(page: Page) {
  await page.getByRole('button', { name: 'Save draft', exact: true }).first().click();
  await expect(page.getByText('Study draft saved. Scientific inputs require platform validation and execution.', { exact: true })).toBeVisible({ timeout: 15000 });
}

for (const recipe of recipes) {
  test(`${recipe.title} authors and exports a persistent unexecuted study`, async ({ page }, testInfo) => {
    await startRecipe(page, recipe);
    await page.getByLabel('Study name', { exact: true }).fill(`Student ${recipe.id}`);
    await page.getByLabel('Research question', { exact: true }).fill(`My ${recipe.id} question`);
    await page.getByRole('navigation', { name: 'Setup sections' }).getByRole('button', { name: /Experiment/ }).click();
    const sampled = recipe.id === 'effects' || recipe.id === 'uncertainty';
    if (sampled) await page.getByLabel('Random seed', { exact: true }).fill('17');
    else {
      await expect(page.getByLabel('Random seed', { exact: true })).toHaveCount(0);
      await expect(page.getByLabel('Requested samples', { exact: true })).toHaveCount(0);
    }
    if (recipe.id === 'effects' || recipe.id === 'uncertainty') {
      await page.getByRole('combobox', { name: 'Vary a physical input', exact: true }).selectOption('geometry.orientation_deg');
      await page.getByRole('button', { name: 'Add parameter', exact: true }).click();
      await page.getByLabel('Minimum', { exact: true }).fill('0');
      await page.getByLabel('Maximum', { exact: true }).fill('180');
      const distribution = page.getByLabel(/^Distribution/);
      if (recipe.id === 'uncertainty') {
        await expect(distribution).toHaveValue('');
        await distribution.selectOption('normal');
        await page.getByLabel('Mean', { exact: true }).fill('90');
        await page.getByLabel('Standard deviation', { exact: true }).fill('20');
      } else await expect(distribution).toHaveValue('uniform');
    }
    await saveDraft(page);
    if (recipe.id === 'weather') {
      await page.getByRole('navigation', { name: 'Setup sections' }).getByRole('button', { name: /Conditions/ }).click();
      await page.getByRole('button', { name: 'Add weather assignment', exact: true }).click();
      await page.getByRole('combobox', { name: 'Weather source', exact: true }).selectOption('amy_batch');
      await page.getByLabel('Actual weather years', { exact: true }).fill('2022, 2023');
      await page.getByRole('button', { name: 'Apply Actual weather years', exact: true }).click();
      await page.getByRole('button', { name: 'Add AMY location', exact: true }).click();
      await page.getByLabel('Location 1 name', { exact: true }).fill('Gothenburg');
      await page.getByLabel('Latitude · degrees', { exact: true }).fill('57.7');
      await page.getByLabel('Longitude · degrees', { exact: true }).fill('11.97');
      await saveDraft(page);
      await captureStudyScreens(page, 'study-conditions');
      await page.getByRole('navigation', { name: 'Setup sections' }).getByRole('button', { name: /Experiment/ }).click();
      await saveDraft(page);
    }
    await page.reload();
    if (sampled) await expect(page.getByLabel('Random seed', { exact: true })).toHaveValue('17');
    else await expect(page.getByLabel('Random seed', { exact: true })).toHaveCount(0);
    await page.getByRole('navigation', { name: 'Study workspace' }).getByRole('link', { name: 'Run', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Your execution options', exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Open verified results', exact: true })).toHaveCount(0);
    const downloading = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download study specification JSON', exact: true }).click();
    const download = await downloading;
    const destination = testInfo.outputPath(`${recipe.id}-draft.json`);
    await download.saveAs(destination);
    const document = JSON.parse(await readFile(destination, 'utf8'));
    expect(document.format).toBe('epsm-study-spec/1');
    expect(document.metadata.name).toBe(`Student ${recipe.id}`);
    expect(document.protocol.question).toBe(`My ${recipe.id} question`);
    expect(document.workflow.sampling.seed).toBe(sampled ? 17 : 0);
    expect(document.workflow.subjects).toEqual([]);
    expect(document).not.toHaveProperty('results');
    if (recipe.id === 'weather') {
      expect(document.workflow.weather[0].request.years).toEqual([2022, 2023]);
      expect(document.workflow.weather[0].request.locations[0]).toMatchObject({ name: 'Gothenburg', latitude: 57.7, longitude: 11.97 });
    }
    if (recipe.id === 'uncertainty') expect(document.workflow.parameters[0].distribution).toEqual({ kind: 'normal', mean: 90, std: 20 });
    await page.getByRole('navigation', { name: 'Study workspace' }).getByRole('link', { name: 'Results', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'No retained results yet', exact: true })).toBeVisible();
  });
}

test('verified worked example supports lazy results, precise CSV export, mobile evidence and retained history after edits', async ({ page }, testInfo) => {
  test.setTimeout(90000);
  const errors: string[] = [];
  const requested: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => { if (request.url().includes('/study-platform/')) requested.push(new URL(request.url()).pathname); });
  await startRecipe(page, recipes[1]);
  await page.getByRole('navigation', { name: 'Setup sections' }).getByRole('button', { name: /Review/ }).click();
  await page.getByRole('button', { name: 'Open worked example', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Verified worked example', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Open verified results', exact: true }).click();
  const retainedUrl = page.url();
  await expect(page.getByText('Viewing 6 of 6 planned evaluations.', { exact: false })).toBeVisible();
  const table = page.getByRole('table', { name: /One row per building/ });
  await expect(table.getByRole('row')).toHaveCount(7);
  await captureStudyScreens(page, 'study-results');
  expect(requested.filter(url => /\.zip$|\/hourly[^/]*\.csv$|\/MANIFEST\.json$|\/archive\/manifest\.json$/i.test(url))).toEqual([]);
  expect(requested.filter(url => /\/cases\//.test(url))).toEqual([]);
  await expect(page.getByRole('link', { name: /Download study data · ZIP/ })).toHaveAttribute('href', /\/downloads\/archive\.zip$/);
  await page.getByLabel('Scenario', { exact: true }).selectOption('windows');
  await page.getByLabel('Engine', { exact: true }).selectOption('epsm_rc');
  await expect(table.getByRole('row')).toHaveCount(2);
  const exporting = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export selected table CSV', exact: true }).click();
  const csv = await exporting;
  const exported = testInfo.outputPath('selected-case.csv'); await csv.saveAs(exported);
  const contents = await readFile(exported, 'utf8');
  const canonical = JSON.parse(await readFile(path.resolve('public/study-platform/examples/renovation-paired/index.json'), 'utf8'));
  const expectedCase = canonical.evaluations.find((row: { scenario: string; engine: string }) => row.scenario === 'windows' && row.engine === 'epsm_rc');
  expect(contents.split('\r\n')).toHaveLength(2);
  expect(contents).toContain(canonical.archiveId);
  expect(contents).toContain(canonical.studyId);
  expect(contents).toContain(expectedCase.caseId);
  expect(contents).toContain(String(expectedCase.metrics.space_heating_demand_kwh));
  expect(contents).toContain('"original_study_id"');
  expect(contents).toContain('"kg CO2e"');
  expect(contents).toContain('Declared modules and 30-year assessment');

  await page.setViewportSize({ width: 390, height: 844 });
  const scrollRegion = page.getByRole('region', { name: 'Scrollable evaluation table', exact: true });
  await scrollRegion.focus();
  const beforeScroll = await scrollRegion.evaluate(element => element.scrollLeft);
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => scrollRegion.evaluate(element => element.scrollLeft)).toBeGreaterThan(beforeScroll);
  const inspect = page.getByRole('button', { name: 'Inspect one, windows, RC', exact: true });
  await inspect.focus(); await page.keyboard.press('Enter');
  const evidence = page.getByRole('dialog', { name: 'Evaluation: one, windows, RC', exact: true });
  await expect(evidence).toBeVisible();
  await expect(evidence.getByText(expectedCase.caseId, { exact: true })).toBeVisible();
  await expect(evidence.getByText('Recorded signals and downloads', { exact: true })).toBeVisible();
  for (const column of canonical.columns) await expect(evidence.getByText(column.label, { exact: true })).toBeVisible();
  const coverage = evidence.getByRole('table', { name: 'Coverage for this evaluation', exact: true });
  await coverage.scrollIntoViewIfNeeded();
  const coverageBounds = await coverage.boundingBox();
  expect(coverageBounds?.height).toBeGreaterThan(100);
  expect(coverageBounds?.width).toBeLessThan(390);
  await expect(coverage.getByRole('row')).toHaveCount(4);
  expect(requested.some(url => /\/cases\//.test(url))).toBe(true);
  expect(requested.some(url => /\.zip$|\/hourly[^/]*\.csv$/i.test(url))).toBe(false);
  await page.keyboard.press('Escape');
  await expect(evidence).toHaveCount(0);
  await expect(inspect).toBeFocused();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: testInfo.outputPath('verified-results-mobile.png'), fullPage: true, animations: 'disabled' });

  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.getByRole('navigation', { name: 'Study workspace' }).getByRole('link', { name: 'Setup', exact: true }).click();
  await page.getByRole('navigation', { name: 'Setup sections' }).getByRole('button', { name: /Experiment/ }).click();
  await page.getByRole('combobox', { name: 'Candidate design', exact: true }).selectOption('lhs');
  await page.getByLabel('Random seed', { exact: true }).fill('123');
  await saveDraft(page);
  await page.getByRole('navigation', { name: 'Study workspace' }).getByRole('link', { name: 'Run', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Your execution options', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open verified results', exact: true })).toHaveCount(0);
  await page.getByRole('link', { name: 'Open retained results', exact: true }).click();
  await expect(page.getByText('This retained run belongs to an earlier configuration.', { exact: false })).toBeVisible();
  await expect(page.getByText('Viewing 6 of 6 planned evaluations.', { exact: false })).toBeVisible();
  await expect(page).toHaveURL(retainedUrl);
  await page.reload();
  await page.getByText('Assumptions and provenance', { exact: true }).click();
  await expect(page.getByText(canonical.archiveId, { exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test('legacy links preserve illustrative evidence and offer exports without execution controls', async ({ page }, testInfo) => {
  await installHistoricalRecords(page, projectId);
  await page.goto(`/projects/${projectId}/studies?study=legacy-study`);
  await expect(page).toHaveURL(/\/legacy-studies\?study=/);
  await expect(page.getByRole('heading', { name: 'Illustrative history', exact: true })).toBeVisible();
  await expect(page.getByText('No scientific engine was executed for these records.', { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: /Save and run|Retry|Cancel study|Run baseline/ })).toHaveCount(0);
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download illustrative JSON', exact: true }).click();
  const download = await downloading; const destination = testInfo.outputPath('legacy-results.json');
  await download.saveAs(destination);
  const document = JSON.parse(await readFile(destination, 'utf8'));
  expect(document.dataStatus).toBe('illustrative');
  expect(document.run.id).toBe('legacy-study');
  expect(document.hourlyCoverage.every((item: { samples: number }) => item.samples === 2)).toBe(true);
});
