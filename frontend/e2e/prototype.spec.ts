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
  await page.getByRole('button', { name: /Draw your own building/ }).click();
  await page.getByRole('button', { name: 'Hypothetical site', exact: true }).click();
  await page.getByLabel('Project name · required').fill(name);
  await page.getByRole('button', { name: 'Create project and check buildings' }).click();
  await expect(page.getByRole('heading', { name: 'Buildings', exact: true })).toBeVisible();
  return page.url().match(/\/projects\/([^/]+)\//)![1];
}

test('demo login, home study choices, private account switching and reload persistence', async ({ page }) => {
  await login(page);
  await expect(page.getByRole('heading', { name: 'Recent studies' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'What do you want to find out?' })).toBeVisible();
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
  await expect(page.getByRole('heading', { name: 'Buildings', exact: true })).toBeVisible();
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
  await expect(page.getByRole('heading', { name: 'Buildings', exact: true })).toBeVisible();
  await page.getByRole('button', { name: /account menu/ }).click();
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Login with Chalmers CID' })).toBeVisible();
});

test('map boundaries, EPC review and bulk property changes remain usable without basemap tiles', async ({ page }) => {
  await login(page);
  await page.route('https://tiles.openfreemap.org/**', route => route.abort());
  await page.goto('/projects/new');
  await expect(page.getByRole('button', { name: 'Select from map', exact: false })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.spatial-summary').first()).toContainText('12 buildings to study');
  await expect(page.getByText(/Basemap tiles are unavailable|basemap did not load|Interactive map unavailable/)).toBeVisible({ timeout: 15000 });
  await page.getByLabel('Editing boundary').selectOption('context');
  await page.getByRole('button', { name: 'Clear context', exact: true }).click();
  await page.getByLabel('Project name · required').fill('Map evidence portfolio');
  await page.getByRole('button', { name: 'Create project and check buildings' }).click();
  await expect(page.getByRole('alert')).toContainText('Draw the surrounding area');
  await page.getByRole('button', { name: 'Use Gothenburg example' }).click();
  await page.getByRole('button', { name: 'Create project and check buildings' }).click();
  await expect(page.getByRole('heading', { name: 'Buildings', exact: true })).toBeVisible();
  const inspector = page.getByRole('complementary', { name: 'Selected building inspector' });
  await expect(inspector.getByText('Qualified single-building EPC', { exact: true })).toBeVisible();
  await inspector.getByRole('checkbox', { name: 'I checked the certificate' }).check();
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
  await expect(page.getByRole('table', { name: 'Group changes · not applied yet' })).toBeVisible();
  await page.getByRole('button', { name: 'Apply 12 changes', exact: true }).click();
  await page.getByRole('button', { name: 'Save inputs', exact: true }).first().click();
  await expect(page.getByText('Building inputs saved.', { exact: false })).toBeVisible();
  await page.reload();
  const fabricFields = page.getByRole('textbox', { name: /Current fabric state/ });
  await expect(fabricFields).toHaveCount(12);
  for (const field of await fabricFields.all()) await expect(field).toHaveValue('renovated');
  await expect(page.getByRole('spinbutton', { name: 'Landala 01 Construction year', exact: true })).toHaveValue('1968');
  await page.getByRole('button', { name: 'Landala 01', exact: true }).click();
  await expect(inspector.getByRole('checkbox', { name: 'I checked the certificate' })).toBeChecked();
});

test('a custom building at an actual site retains geographic boundaries and linked previews', async ({ page }) => {
  await login(page);
  await page.goto('/projects/new');
  await page.getByRole('button', { name: /Draw your own building/ }).click();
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
  await page.getByRole('button', { name: 'Create project and check buildings' }).click();
  await expect(page.getByRole('heading', { name: 'Buildings', exact: true })).toBeVisible();
  const id = page.url().match(/\/projects\/([^/]+)\//)![1];
  await page.getByRole('button', { name: 'Map', exact: true }).click();
  await expect(page.locator('.spatial-map canvas')).toBeVisible();
  await expect(page.locator('.spatial-map-legend')).not.toContainText('Not drawn');
  await expect(page.getByText("This project's building isn't placed on a real map.", { exact: false })).toHaveCount(0);
  await page.reload();
  await expect(page.locator('.spatial-map-legend')).not.toContainText('Not drawn');
  await expect(page.getByRole('button', { name: 'Custom building', exact: false })).toBeVisible();
  await page.getByRole('button', { name: '3D preview', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Interactive building massing preview' })).toBeVisible();
  await expect(page.locator('.spatial-viewer-host canvas')).toBeVisible();
  await page.goto(`/projects/${id}`);
  await expect(page.getByText('A building you drew at a real place', { exact: true })).toBeVisible();
});

test('catalogue search, construction layers and the mobile inspector support keyboard close and reload', async ({ page }) => {
  await login(page);
  await page.goto('/materials');
  await expect(page.getByText('From EPSM Data', { exact: false })).toBeVisible();
  await page.getByRole('textbox', { name: 'Search the Material Database', exact: true }).fill('stone wool batts');
  await expect(page.getByRole('button', { name: 'Stone wool batts', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Spruce plywood, 460 kg/m³', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Stone wool batts', exact: true }).click();
  const desktopInspector = page.getByRole('complementary', { name: 'Selected record' });
  await expect(desktopInspector.getByRole('heading', { name: 'Stone wool batts' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Material Database', exact: true })).toBeVisible();
  await expect(desktopInspector.getByText('Thermal conductivity', { exact: true })).toBeVisible();
  await expect(desktopInspector.getByText('0.036 W/(m·K)', { exact: true })).toBeVisible();
  await expect(desktopInspector.getByText('material:8c0e602f796d38cb', { exact: true })).toBeVisible();
  await desktopInspector.getByRole('button', { name: 'Close record' }).click();
  await page.getByRole('button', { name: 'Constructions', exact: true }).click();
  await page.getByRole('textbox', { name: 'Search the Material Database', exact: true }).fill('timber frame wall');
  const wall = page.getByRole('button', { name: 'Timber frame wall, 195 + 70 mm mineral wool, 45 mm facade insulation behind timber panelling', exact: true });
  await wall.click();
  await expect(desktopInspector.getByRole('heading', { name: 'Construction layers' })).toBeVisible();
  await expect(desktopInspector.getByText('Used in: Single-family house, Swedish era 5, standard renovation.', { exact: true })).toBeVisible();
  await expect(desktopInspector.getByText('22 mm', { exact: true })).toBeVisible();
  await expect(desktopInspector.getByText('195 mm', { exact: true })).toBeVisible();
  await expect(desktopInspector.getByRole('definition').filter({ hasText: '357 mm' })).toBeVisible();
  await captureBoth(page, 'materials');
  await page.setViewportSize({ width: 390, height: 844 });
  const drawer = page.getByRole('dialog', { name: 'Selected record' });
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
  // On a phone the dialog has one close control (#160).
  await expect(drawer.getByRole('button', { name: 'Close record' })).toBeHidden();
  await drawer.getByRole('button', { name: 'Close inspector' }).click();
  await expect(drawer).toHaveCount(0);
  const size = await page.evaluate(() => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth }));
  expect(size.scrollWidth).toBeLessThanOrEqual(size.width);
});

test('start a study from Home, pick buildings and engines, and download the study bundle', async ({ page }) => {
  await login(page);
  await page.getByRole('link', { name: /Compare/ }).click();
  await expect(page.getByRole('heading', { name: 'Choose how to set up your study' })).toBeVisible();
  await page.getByRole('button', { name: /Compare versions of a building/ }).click();
  await expect(page.getByRole('heading', { name: 'Your question' })).toBeVisible();
  await page.getByLabel('Study name').fill('Window comparison');
  await page.getByLabel('Study name').blur();
  await page.getByRole('button', { name: 'Continue to buildings' }).click();
  await page.getByRole('checkbox', { name: /Landala 01/ }).check();
  await page.getByRole('button', { name: 'Continue to versions' }).click();
  await page.getByRole('checkbox', { name: /Air leakage/ }).check();
  await page.getByLabel('Air leakage, version 1').fill('0.8');
  await page.getByLabel('Air leakage, version 1').blur();
  await page.getByRole('button', { name: 'Add a value' }).click();
  await expect(page.getByRole('status').filter({ hasText: '3 versions of each building' })).toBeVisible();
  await captureBoth(page, 'study-versions');
  await page.getByRole('button', { name: 'Continue to weather' }).click();
  await page.getByLabel('Weather year').selectOption(String(new Date().getFullYear() - 1));
  await page.getByRole('button', { name: 'Continue to simulation engines' }).click();
  await page.getByRole('checkbox', { name: /EnergyPlus/ }).check();
  await page.getByRole('button', { name: 'Continue to outputs' }).click();
  await page.getByRole('group', { name: 'Cooling demand' }).getByRole('checkbox', { name: 'For the year' }).check();
  await expect(page.getByRole('group', { name: 'Space heating demand per floor area' })).toHaveCount(0);
  await captureBoth(page, 'study-outputs');
  await page.getByRole('button', { name: 'Continue to download' }).click();
  await captureBoth(page, 'study-download');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download study bundle' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('window-comparison.study.json');
  const bundle = JSON.parse(await readFile(await file.path(), 'utf8'));
  expect(bundle.workflow).toMatchObject({ format: 'epsm-workflow/1', template: 'comparative', engines: ['epsm_rc', 'energyplus'] });
  expect(bundle.workflow.weather).toEqual([expect.objectContaining({ request: expect.objectContaining({ kind: 'amy_batch', provider: 'smhi', years: [new Date().getFullYear() - 1] }) })]);
  expect(bundle.workflow.outputs).toEqual([
    { name: 'space_heating_demand_kwh', resolution: 'hourly', unit: 'kWh' },
    { name: 'cooling_demand_kwh', resolution: 'annual', unit: 'kWh' },
    { name: 'space_heating_carrier_input_kwh', resolution: 'annual', unit: 'kWh' },
  ]);
  expect(bundle.workflow.parameters).toEqual([{ binding: 'hvac.airflow.envelope_infiltration_l_s_m2', kind: 'categorical', choices: [0.8, 0.3] }]);
  expect(bundle.workflow.subjects).toEqual([expect.objectContaining({ id: 'gbg-1', building: null, source: expect.objectContaining({ kind: 'drawn', model: expect.objectContaining({ type: 'multi_family', heating: 'district_heat' }) }) })]);
  await page.goto('/home');
  await expect(page.getByRole('row', { name: /Window comparison/ })).toBeVisible();
});
