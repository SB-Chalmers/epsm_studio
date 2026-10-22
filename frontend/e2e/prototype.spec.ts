// SPDX-License-Identifier: MIT
import { expect, test, type Page } from '@playwright/test';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';

test.use({ launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } });

const pageErrors: string[] = [];
test.beforeEach(async ({ page }) => {
  pageErrors.length = 0;
  page.on('pageerror', error => pageErrors.push(error.message));
  // Geometry and account behavior must work without external basemap services.
  await page.route('https://**/*', route => route.abort());
  await page.route('https://tiles.openfreemap.org/**', route => route.fulfill({
    contentType: 'application/json',
    body: JSON.stringify({ version: 8, sources: {}, layers: [{ id: 'test-paper', type: 'background', paint: { 'background-color': '#f1f2ee' } }] }),
  }));
});
test.afterEach(async () => { expect(pageErrors, 'No uncaught browser errors').toEqual([]); });

async function captureBoth(page: Page, name: string) {
  const directory = path.resolve('test-results/screenshots');
  await mkdir(directory, { recursive: true });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur(); window.scrollTo(0, 0); });
  await page.screenshot({ path: path.join(directory, `${name}-desktop.png`), fullPage: true, animations: 'disabled' });
  await page.setViewportSize({ width: 834, height: 1112 });
  await page.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur(); window.scrollTo(0, 0); });
  await page.screenshot({ path: path.join(directory, `${name}-tablet.png`), fullPage: true, animations: 'disabled' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur(); window.scrollTo(0, 0); });
  await page.screenshot({ path: path.join(directory, `${name}-mobile.png`), fullPage: true, animations: 'disabled' });
  const layout = await page.evaluate(() => ({
    width: innerWidth, scrollWidth: document.documentElement.scrollWidth,
    overflow: [...document.querySelectorAll<HTMLElement>('body *')].filter(element => { const rect = element.getBoundingClientRect(); return rect.left >= 0 && rect.right > innerWidth + 1; }).slice(0, 15).map(element => ({ tag: element.tagName, className: element.className, width: Math.round(element.getBoundingClientRect().width), right: Math.round(element.getBoundingClientRect().right) })),
  }));
  expect(layout.scrollWidth, `${name} should fit the mobile viewport: ${JSON.stringify(layout)}`).toBeLessThanOrEqual(layout.width);
  await page.setViewportSize({ width: 1440, height: 1000 });
}

async function login(page: Page) {
  await page.goto('/login');
  await expect(page.getByRole('button', { name: 'Login with Chalmers CID' })).toBeVisible();
  await captureBoth(page, 'login');
  await page.getByRole('button', { name: 'Login with Chalmers CID' }).click();
  await expect(page.getByRole('heading', { name: 'Welcome back, Alex.' })).toBeVisible();
  await captureBoth(page, 'home');
}

async function customProject(page: Page, name: string) {
  await page.goto('/projects/new');
  await page.getByRole('button', { name: /Author a custom building/ }).click();
  await page.getByRole('button', { name: 'Hypothetical site', exact: true }).click();
  await page.getByLabel('Project name · required').fill(name);
  await page.getByRole('button', { name: 'Create project & review buildings' }).click();
  await expect(page.getByRole('heading', { name: 'Buildings & evidence' })).toBeVisible();
  return page.url().match(/\/projects\/([^/]+)\//)![1];
}

test('demo login, home resources, private account switching and reload persistence', async ({ page }) => {
  await login(page);
  await expect(page.getByRole('heading', { name: 'Recent studies' })).toBeVisible();
  await page.getByRole('link', { name: 'System status', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'A quiet view of the queue' })).toBeVisible();
  await expect(page.getByText('CPU utilisation', { exact: true })).toBeVisible();
  await expect(page.getByText('Demonstration telemetry.', { exact: false })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  const menu = page.getByRole('button', { name: 'Open navigation', exact: true });
  await menu.click();
  await expect(page.getByRole('button', { name: 'Close navigation', exact: true }).first()).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Escape');
  await expect(menu).toHaveAttribute('aria-expanded', 'false');
  await expect(menu).toBeFocused();
  await page.setViewportSize({ width: 1440, height: 1000 });

  const id = await customProject(page, 'Alex private courtyard');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Buildings & evidence' })).toBeVisible();
  await page.goto('/settings');
  await page.getByLabel('Switch demo account').selectOption({ label: 'Sam Berg' });
  await expect(page.getByRole('heading', { name: 'Welcome back, Sam.' })).toBeVisible();
  await expect(page.getByText('Alex private courtyard', { exact: true })).toHaveCount(0);
  await page.goto(`/projects/${id}/buildings`);
  await expect(page.getByRole('heading', { name: 'Project unavailable' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Project unavailable' })).toBeVisible();
  await page.goto('/settings');
  await expect(page.getByLabel('Switch demo account')).toHaveValue('demo-sam');
  await page.getByLabel('Switch demo account').selectOption({ label: 'Alex Lind' });
  await expect(page.getByRole('heading', { name: 'Welcome back, Alex.' })).toBeVisible();
  await page.goto(`/projects/${id}/buildings`);
  await expect(page.getByRole('heading', { name: 'Buildings & evidence' })).toBeVisible();
  await page.getByRole('button', { name: 'User menu' }).click();
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Login with Chalmers CID' })).toBeVisible();
});

test('draw a custom building, author a study, inspect a verified example and export its evidence', async ({ page }, testInfo) => {
  test.setTimeout(90000);
  await login(page);
  await page.goto('/projects/new');
  await page.getByRole('button', { name: /Author a custom building/ }).click();
  await page.getByLabel('Synthetic neighbourhood').selectOption('urban_lowrise_dense');
  await page.getByRole('button', { name: 'Draw polygon', exact: true }).click();
  const canvas = page.getByRole('img', { name: /Metric footprint drawing canvas/ });
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  expect(box).not.toBeNull();
  for (const [x, y] of [[.3, .3], [.7, .3], [.7, .5], [.5, .5], [.5, .7], [.3, .7]]) await canvas.click({ position: { x: box!.width * x, y: box!.height * y } });
  await page.getByRole('button', { name: 'Finish polygon (6 vertices)' }).click();
  await expect(page.getByText('6 vertices', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.getByText('4 vertices', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  await expect(page.getByText('6 vertices', { exact: true })).toBeVisible();
  await page.getByLabel('Project name · required').fill('Courtyard alternatives');
  await page.getByRole('button', { name: 'Create project & review buildings' }).click();
  await expect(page.getByRole('heading', { name: 'Buildings & evidence' })).toBeVisible();
  const id = page.url().match(/\/projects\/([^/]+)\//)![1];
  const inspector = page.getByRole('complementary', { name: 'Selected building inspector' });
  await inspector.getByLabel(/^Construction year/).fill('1982');
  await page.getByRole('button', { name: 'Save inputs', exact: true }).first().click();
  await expect(page.getByText('Building inputs saved.', { exact: false })).toBeVisible();
  await captureBoth(page, 'buildings');
  await page.goto(`/projects/${id}/studies/new`);
  await page.getByRole('radio', { name: /^Compare/ }).check();
  await page.getByRole('button', { name: 'Start Compare alternatives', exact: true }).click();
  await page.getByLabel('Study name', { exact: true }).fill('Resilient courtyard');
  await page.getByRole('button', { name: 'Save draft', exact: true }).first().click();
  await expect(page.getByText('Study draft saved.', { exact: false })).toBeVisible();
  await page.getByRole('navigation', { name: 'Setup sections' }).getByRole('button', { name: /Review/ }).click();
  await page.getByRole('button', { name: 'Open worked example', exact: true }).click();
  await page.getByRole('link', { name: 'Open verified results', exact: true }).click();
  await expect(page.getByText('Viewing 6 of 6 planned evaluations.', { exact: false })).toBeVisible();
  await expect(page.getByRole('table', { name: /One row per building/ }).getByRole('row')).toHaveCount(7);
  await expect(page.getByRole('heading', { name: 'Robust package ranking' })).toHaveCount(0);
  await captureBoth(page, 'results');
  const retainedUrl = page.url();
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export selected table CSV', exact: true }).click();
  const download = await downloadPromise;
  const exported = testInfo.outputPath('retained-results.csv');
  await download.saveAs(exported);
  const document = await readFile(exported, 'utf8');
  expect(document.split('\r\n')).toHaveLength(7);
  expect(document).toContain('verified_worked_example');
  expect(document).toContain('"original_study_id"');
  await page.goto(`/projects/${id}/buildings`);
  await page.getByRole('complementary', { name: 'Selected building inspector' }).getByLabel(/^Construction year/).fill('1983');
  await page.getByRole('button', { name: 'Save inputs', exact: true }).first().click();
  await expect(page.getByText('Building inputs saved.', { exact: false })).toBeVisible();
  await page.goto(retainedUrl);
  await expect(page.getByText('Viewing 6 of 6 planned evaluations.', { exact: false })).toBeVisible();
});

test('map boundaries, EPC review and bulk property changes remain usable without basemap tiles', async ({ page }) => {
  await login(page);
  await page.route('https://tiles.openfreemap.org/**', route => route.abort());
  await page.goto('/projects/new');
  await expect(page.getByRole('button', { name: 'Select from map', exact: false })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.spatial-summary').first()).toContainText('12 simulation targets');
  await expect(page.getByText(/Basemap tiles are unavailable|basemap did not load|Interactive map unavailable/)).toBeVisible({ timeout: 15000 });
  await page.getByLabel('Editing boundary').selectOption('context');
  await page.getByRole('button', { name: 'Clear context', exact: true }).click();
  await page.getByLabel('Project name · required').fill('Map evidence portfolio');
  await page.getByRole('button', { name: 'Create project & review buildings' }).click();
  await expect(page.getByRole('alert')).toContainText('Draw a context area');
  await page.getByRole('button', { name: 'Use Gothenburg sample' }).click();
  await page.getByRole('button', { name: 'Create project & review buildings' }).click();
  await expect(page.getByRole('heading', { name: 'Buildings & evidence' })).toBeVisible();
  const inspector = page.getByRole('complementary', { name: 'Selected building inspector' });
  await expect(inspector.getByText('Qualified single-building EPC', { exact: true })).toBeVisible();
  await inspector.getByRole('checkbox', { name: 'I reviewed the linked evidence' }).check();
  await page.getByRole('button', { name: 'Landala 02', exact: true }).click();
  await expect(inspector.getByText('Shared certificate', { exact: true })).toBeVisible();
  await expect(inspector.getByText('Shared values are not allocated', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Landala 07', exact: true }).click();
  await expect(inspector.getByText('Conflicting certificates', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Select all included', exact: true }).click();
  await page.getByRole('combobox', { name: 'Property', exact: true }).selectOption('fabric');
  await page.getByRole('textbox', { name: 'New value', exact: true }).fill('renovated');
  await page.getByRole('combobox', { name: 'Assignment mode', exact: true }).selectOption('replace');
  await page.getByRole('button', { name: 'Preview changes', exact: true }).click();
  await expect(page.getByRole('table', { name: 'Pending group changes · not yet applied' })).toBeVisible();
  await page.getByRole('button', { name: 'Apply 12 changes', exact: true }).click();
  await page.getByRole('button', { name: 'Save inputs', exact: true }).first().click();
  await expect(page.getByText('Building inputs saved.', { exact: false })).toBeVisible();
  await page.reload();
  const fabricFields = page.getByRole('textbox', { name: /Current fabric state/ });
  await expect(fabricFields).toHaveCount(12);
  for (const field of await fabricFields.all()) await expect(field).toHaveValue('renovated');
  await expect(page.getByRole('spinbutton', { name: 'Landala 01 Construction year', exact: true })).toHaveValue('1968');
  await page.getByRole('button', { name: 'Landala 01', exact: true }).click();
  await expect(inspector.getByRole('checkbox', { name: 'I reviewed the linked evidence' })).toBeChecked();
});

test('preferences persist while recorded illustrative settings remain unchanged', async ({ page }) => {
  await login(page);
  await page.goto('/settings');
  await page.getByRole('combobox', { name: /^Display density/ }).selectOption('compact');
  await expect(page.getByRole('combobox', { name: /^Display density/ })).toHaveValue('compact');
  await expect(page.getByText('Preferences saved in this browser.', { exact: true })).toBeVisible();
  await page.getByRole('checkbox', { name: /Reduce motion/ }).click();
  await expect(page.getByRole('checkbox', { name: /Reduce motion/ })).toBeChecked();
  await page.getByRole('combobox', { name: /^Energy engine/ }).selectOption('energyplus');
  await expect(page.getByRole('combobox', { name: /^Energy engine/ })).toHaveValue('energyplus');
  await page.getByRole('combobox', { name: /^Weather / }).selectOption('amy');
  await expect(page.getByRole('combobox', { name: /^Weather / })).toHaveValue('amy');
  await page.getByLabel(/^Carbon assessment period/).fill('35');
  await expect(page.getByLabel(/^Carbon assessment period/)).toHaveValue('35');
  await page.reload();
  await expect(page.getByLabel(/^Display density/)).toHaveValue('compact');
  await expect(page.getByRole('checkbox', { name: /Reduce motion/ })).toBeChecked();
  await expect(page.getByLabel(/^Energy engine/)).toHaveValue('energyplus');
  await expect(page.getByLabel(/^Carbon assessment period/)).toHaveValue('35');
  await page.goto('/projects/demo-alex-landala/baseline');
  await expect(page.getByRole('heading', { name: 'Illustrative history', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Run baseline', exact: true })).toHaveCount(0);
  await expect(page.getByRole('table', { name: 'Preserved baselines and studies', exact: true })).toBeVisible();
  await page.goto('/settings');
  await expect(page.getByLabel(/^Energy engine/)).toHaveValue('energyplus');
  await expect(page.getByLabel(/^Carbon assessment period/)).toHaveValue('35');
});

test('unfinished legacy study evidence stays read only and new drafts do not invent attempts', async ({ page }) => {
  await login(page);
  await page.goto('/projects/demo-alex-landala/studies?study=demo-alex-landala-draft');
  await expect(page.getByRole('heading', { name: 'Illustrative history', exact: true })).toBeVisible();
  await expect(page.getByText('Original record · draft · revision 1.', { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: /Retry unfinished|Cancel study|Save and run/ })).toHaveCount(0);
  await page.goto('/projects/demo-alex-landala/studies/new');
  await page.getByRole('radio', { name: /^Explore/ }).check();
  await page.getByRole('button', { name: 'Start Explore input effects', exact: true }).click();
  await page.getByRole('navigation', { name: 'Study workspace' }).getByRole('link', { name: 'Run', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Your execution options', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Retained runs', exact: true })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Your execution options', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open verified results', exact: true })).toHaveCount(0);
});

test('unsaved study edits survive project switches and reloads without affecting another draft', async ({ page }) => {
  await login(page);
  page.on('dialog', dialog => dialog.accept());
  const otherProject = await customProject(page, 'A separate draft workspace');
  await page.goto('/projects/demo-alex-landala/studies/new');
  await page.getByRole('radio', { name: /^Compare/ }).check();
  await page.getByRole('button', { name: 'Start Compare weather conditions', exact: true }).click();
  await expect(page).toHaveURL(/\/studies\/study-[^/]+\/setup$/);
  const firstDraft = page.url();
  await page.getByLabel('Study name', { exact: true }).fill('Uncommitted climate grid');
  await expect(page.getByText('Edits are recovered locally.', { exact: false })).toBeVisible();
  await page.goto(`/projects/${otherProject}/studies/new`);
  await page.getByRole('radio', { name: /^Explore/ }).check();
  await page.getByRole('button', { name: 'Start Explore input uncertainty', exact: true }).click();
  await expect(page).toHaveURL(/\/studies\/study-[^/]+\/setup$/);
  const otherDraft = page.url();
  await page.getByLabel('Study name', { exact: true }).fill('A separate question');
  await expect(page.getByText('Edits are recovered locally.', { exact: false })).toBeVisible();
  await page.goto(firstDraft);
  await expect(page.getByLabel('Study name', { exact: true })).toHaveValue('Uncommitted climate grid');
  await page.reload();
  await expect(page.getByLabel('Study name', { exact: true })).toHaveValue('Uncommitted climate grid');
  await page.goto(otherDraft);
  await expect(page.getByLabel('Study name', { exact: true })).toHaveValue('A separate question');
  await page.getByRole('button', { name: 'Save draft', exact: true }).first().click();
  await expect(page.getByText('Study draft saved.', { exact: false })).toBeVisible();
});

test('a custom building at an actual site retains geographic boundaries and linked previews', async ({ page }) => {
  await login(page);
  await page.goto('/projects/new');
  await page.getByRole('button', { name: /Author a custom building/ }).click();
  await page.getByRole('button', { name: 'Actual site', exact: true }).click();
  await expect(page.getByLabel('Longitude (°)')).toHaveValue('11.9665');
  await expect(page.getByLabel('Latitude (°)')).toHaveValue('57.6983');
  await expect(page.getByRole('region', { name: 'Site map and area selection' })).toBeVisible();
  await page.getByLabel('Rectangle length (m)').fill('25');
  await page.getByLabel('Rectangle width (m)').fill('16');
  await page.getByRole('button', { name: 'Apply rectangle', exact: true }).click();
  await page.getByLabel('Rotate clockwise (°)').fill('15');
  await page.getByRole('button', { name: 'Rotate outline', exact: true }).click();
  await page.getByLabel('Project name · required').fill('Actual-site infill');
  await page.getByRole('button', { name: 'Create project & review buildings' }).click();
  await expect(page.getByRole('heading', { name: 'Buildings & evidence' })).toBeVisible();
  const id = page.url().match(/\/projects\/([^/]+)\//)![1];
  await page.getByRole('button', { name: 'Map', exact: true }).click();
  await expect(page.locator('.spatial-map canvas')).toBeVisible();
  await expect(page.locator('.spatial-map-legend')).not.toContainText('Not drawn');
  await expect(page.getByText('This project uses local hypothetical geometry.', { exact: false })).toHaveCount(0);
  await page.reload();
  await expect(page.locator('.spatial-map-legend')).not.toContainText('Not drawn');
  await expect(page.getByRole('button', { name: 'Custom building', exact: false })).toBeVisible();
  await page.getByRole('button', { name: '3D preview', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Interactive building massing preview' })).toBeVisible();
  await expect(page.locator('.spatial-viewer-host canvas')).toBeVisible();
  await page.goto(`/projects/${id}`);
  await expect(page.getByText('Authored at an actual site', { exact: true })).toBeVisible();
});

test('catalogue search, construction layers and the mobile inspector support keyboard close and reload', async ({ page }) => {
  await login(page);
  await page.goto('/materials');
  await page.getByRole('textbox', { name: 'Search catalogue', exact: true }).fill('mineral');
  await expect(page.getByRole('button', { name: 'Mineral wool', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Concrete', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Mineral wool', exact: true }).click();
  const desktopInspector = page.getByRole('complementary', { name: 'Selected catalogue record' });
  await expect(desktopInspector.getByRole('heading', { name: 'Mineral wool' })).toBeVisible();
  await desktopInspector.getByRole('button', { name: 'Close record' }).click();
  await page.getByRole('button', { name: 'Constructions', exact: true }).click();
  const wall = page.getByRole('button', { name: 'MF SE.02 · external wall', exact: true });
  await wall.click();
  await expect(desktopInspector.getByRole('heading', { name: 'Construction layers' })).toBeVisible();
  await expect(desktopInspector.getByText('20 mm', { exact: true })).toBeVisible();
  await expect(desktopInspector.getByText('80 mm', { exact: true })).toBeVisible();
  await expect(desktopInspector.getByText('180 mm', { exact: true })).toBeVisible();
  await captureBoth(page, 'materials');
  await page.setViewportSize({ width: 390, height: 844 });
  const drawer = page.getByRole('dialog', { name: 'Selected catalogue record' });
  await expect(drawer).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(drawer).toHaveCount(0);
  await expect(wall).toBeFocused();
  await expect(page).not.toHaveURL(/selected=/);
  await wall.click();
  await expect(drawer).toBeVisible();
  await page.reload();
  await expect(drawer).toBeVisible();
  await expect(drawer.getByRole('heading', { name: 'Construction layers' })).toBeVisible();
  await drawer.getByRole('button', { name: 'Close record' }).click();
  await expect(drawer).toHaveCount(0);
  const size = await page.evaluate(() => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth }));
  expect(size.scrollWidth).toBeLessThanOrEqual(size.width);
});

test('building draft recovery stays separate from study authoring and preserved baseline evidence', async ({ page }) => {
  await login(page);
  page.on('dialog', dialog => dialog.accept());
  const other = await customProject(page, 'Independent building draft');
  await page.goto('/projects/demo-alex-landala/buildings');
  await page.getByRole('complementary', { name: 'Selected building inspector' }).getByLabel(/^Construction year/).fill('1969');
  await page.getByRole('navigation', { name: 'Project navigation' }).getByRole('link', { name: /^Studies/ }).click();
  await page.getByRole('link', { name: 'New study', exact: true }).click();
  await page.getByRole('button', { name: 'Start Assess performance', exact: true }).click();
  await page.getByRole('button', { name: 'Add selected project buildings as unresolved inputs', exact: true }).click();
  await expect(page.getByText('No physical properties are invented or transferred', { exact: false })).toBeVisible();
  await page.goto('/projects/demo-alex-landala/buildings');
  await expect(page.getByRole('complementary', { name: 'Selected building inspector' }).getByLabel(/^Construction year/)).toHaveValue('1969');
  await page.getByRole('button', { name: 'Discard draft & reload saved inputs', exact: true }).click();
  await expect(page.getByText('Draft discarded. Current saved inputs restored.', { exact: true })).toBeVisible();
  const yearInput = page.getByRole('complementary', { name: 'Selected building inspector' }).getByLabel(/^Construction year/);
  await yearInput.fill(String(Number(await yearInput.inputValue()) + 1));
  await page.getByRole('button', { name: 'Save inputs', exact: true }).first().click();
  await expect(page.getByText('Building inputs saved.', { exact: false })).toBeVisible();
  await page.goto('/projects/demo-alex-landala/baseline');
  await expect(page.getByRole('heading', { name: 'Illustrative history', exact: true })).toBeVisible();
  await expect(page.getByText('Original record · completed · revision 1.', { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Run baseline', exact: true })).toHaveCount(0);
  await page.getByRole('combobox', { name: 'Switch project', exact: true }).selectOption(other);
  await expect(page.getByRole('heading', { name: 'Independent building draft', exact: true })).toBeVisible();
});
