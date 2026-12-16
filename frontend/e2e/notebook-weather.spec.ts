// SPDX-License-Identifier: MIT
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const chapter = (page: Page, name: RegExp) => page.getByRole('navigation', { name: 'Study chapters', exact: true }).getByRole('link', { name });
async function start(page: Page) {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Login with Chalmers CID', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login(?:$|\?)/);
  await page.goto('/projects/demo-alex-landala/studies/new');
  await page.getByRole('button', { name: /^Explore\b/ }).click();
  await page.getByRole('button', { name: /^Training data\b/ }).click();
  await chapter(page, /Conditions/).click();
  await expect(page.getByRole('heading', { name: 'Your weather selection', exact: true })).toBeVisible();
}
async function source(page: Page, name: 'SMHI' | 'OneBuilding' | 'Supplied EPWs') {
  await page.getByRole('group', { name: 'Weather catalogue source' }).getByRole('button', { name: new RegExp(`^${name} `) }).click();
  if (name === 'SMHI') await expect(page.getByText('1,005 locations in this view', { exact: true })).toBeVisible();
  if (name === 'OneBuilding') await expect(page.getByText('293 locations in this view', { exact: true })).toBeVisible();
}
async function workflowDownload(page: Page, info: TestInfo) {
  await chapter(page, /\bReview\b/).click();
  await page.getByText('Reproducibility & owner documents', { exact: true }).click();
  const event = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download workflow specification', exact: true }).click();
  const filename = info.outputPath(`weather-workflow-${Date.now()}.json`);
  await (await event).saveAs(filename);
  return JSON.parse(await readFile(filename, 'utf8'));
}

test('actual provider catalogue and offline basemap open in Sweden with explicit coordinate projection', async ({ page }) => {
  const requests: { url: string; status: number }[] = [];
  page.on('response', response => { if (/\/weather-catalogue\//.test(response.url())) requests.push({ url: response.url(), status: response.status() }); });
  await start(page);
  const map = page.getByRole('figure', { name: 'Weather station map', exact: true });
  await expect(map.getByRole('button', { name: 'Sweden', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(map.getByText(/EPSG:4326.*EPSG:3857/)).toBeVisible();
  await expect(map.locator('canvas.maplibregl-canvas')).toBeVisible();
  await expect.poll(() => requests.filter(request => /\/(land|countries)\.geojson$/.test(request.url) && request.status === 200).length).toBe(2);
  expect(await map.locator('canvas').evaluate(canvas => Boolean((canvas as HTMLCanvasElement).getContext('webgl2') || (canvas as HTMLCanvasElement).getContext('webgl')))).toBe(true);
  await source(page, 'OneBuilding');
  await expect(page.getByRole('combobox', { name: 'Country', exact: true })).toHaveValue('SWE');
  await map.getByRole('button', { name: 'World', exact: true }).click();
  await expect(page.getByText('17,329 locations in this view', { exact: true })).toBeVisible();
  await map.getByRole('button', { name: 'Sweden', exact: true }).click();
  await expect(page.getByText('293 locations in this view', { exact: true })).toBeVisible();
  await expect(map.getByText('Made with Natural Earth · public domain', { exact: true })).toBeVisible();
  await expect(page.getByText(/simple basemap is unavailable/)).toHaveCount(0);
  expect(requests.some(request => /catalogue\.json\.gz$/.test(request.url) && request.status === 200)).toBe(true);
});

test('SMHI year batches, future scenarios, recovery, summaries and clearing stay outside canonical weather', async ({ page }, info) => {
  await start(page);
  await source(page, 'SMHI');
  await page.getByRole('textbox', { name: 'Search weather locations' }).fill('smhi:71420');
  await expect(page.getByText('1 locations in this view', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Select all matching locations', exact: true }).click();
  await page.getByRole('button', { name: 'All candidate years at selected stations', exact: true }).click();
  await page.getByRole('checkbox', { name: 'Include future climate scenarios' }).check();
  await page.getByRole('button', { name: 'SSP2-4.5', exact: true }).click();
  await page.getByRole('button', { name: '2080', exact: true }).click();
  let summary = page.getByRole('region', { name: 'Your weather selection', exact: true });
  await expect(summary.getByText('Göteborg A', { exact: true })).toBeVisible();
  await expect(summary.getByText(/AMY candidate years: 1999, 2000, 2001/)).toContainText('2025');
  await expect(summary.getByText(/SSP2-4.5/)).toContainText('2050, 2080');
  await expect(page.locator('.nb-save')).toContainText('Saved in this browser');
  await page.reload();
  await expect(page.getByRole('button', { name: 'SSP2-4.5', exact: true })).toHaveAttribute('aria-pressed', 'true');
  const workflow = await workflowDownload(page, info);
  expect(workflow.weather).toHaveLength(5);
  expect(workflow.baseline).toBe(false);
  expect(workflow.weather.every((entry: { request: { kind: string } }) => entry.request.kind === 'tmy')).toBe(true);
  summary = page.getByRole('region', { name: 'Your weather selection', exact: true });
  await expect(summary.getByText('Göteborg A', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Accept authoring review' })).toBeDisabled();
  await chapter(page, /Conditions/).click();
  await page.getByRole('combobox', { name: 'Climate projection family' }).selectOption('rcp');
  await page.getByRole('button', { name: 'RCP4.5', exact: true }).click();
  await expect(page.getByRole('button', { name: 'SSP2-4.5', exact: true })).toHaveCount(0);
  await source(page, 'SMHI');
  await page.getByRole('textbox', { name: 'Search weather locations' }).fill('smhi:71420');
  await page.getByRole('button', { name: 'Unselect all in this view', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Your weather selection' }).getByText('Göteborg A', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'RCP4.5', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Clear all pending weather choices', exact: true }).click();
  await expect(page.getByRole('checkbox', { name: 'Include future climate scenarios' })).not.toBeChecked();
  const final = await workflowDownload(page, info);
  expect(final).toEqual(workflow);
  await expect(page.getByRole('button', { name: 'Accept authoring review' })).toBeEnabled();
});

test('OneBuilding source periods remain readable in summaries and supplied batch application retains original requests', async ({ page }, info) => {
  await start(page);
  await source(page, 'OneBuilding');
  await page.getByRole('textbox', { name: 'Search weather locations' }).fill('SWE_VG_Goteborg.025130');
  await page.getByRole('button', { name: 'Select all matching locations', exact: true }).click();
  await page.getByRole('button', { name: 'All listed datasets at selected locations', exact: true }).click();
  const summary = page.getByRole('region', { name: 'Your weather selection', exact: true });
  await expect(summary.getByText('Goteborg VG SWE', { exact: true })).toBeVisible();
  await expect(summary.getByText(/TMYx · 2011–2025/)).toContainText('2004–2018');
  await source(page, 'Supplied EPWs');
  await page.getByRole('button', { name: 'Unselect all in this view', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Keep at least one weather file assigned');
  await expect(summary.getByText('Malmö', { exact: true })).toBeVisible();
  const stations = page.getByRole('group', { name: 'Weather locations', exact: true });
  for (const name of [/Select location Malmö/, /Select location Ljungskile/, /Select location Stockholm/, /Select location Kiruna/]) await stations.getByRole('checkbox', { name }).uncheck();
  await expect(stations.getByRole('checkbox', { name: /Select location Gothenburg/ })).toBeChecked();
  await expect(summary.getByText('Goteborg VG SWE', { exact: true })).toBeVisible();
  const workflow = await workflowDownload(page, info);
  const original = JSON.parse(await readFile(path.resolve('public/study-authoring/notebook/studies/training-pilot.workflow.json'), 'utf8'));
  expect(workflow.weather).toEqual(original.weather.filter((entry: { id: string }) => entry.id === 'goteborg-tmy'));
  expect(workflow.engine_settings).toEqual(original.engine_settings);
  expect(workflow.baseline).toBe(false);
  await expect(page.getByRole('button', { name: 'Accept authoring review' })).toBeDisabled();
});

test('Conditions basemap, selections and detailed summary fit desktop and mobile', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1024 });
  await start(page);
  await source(page, 'SMHI');
  await page.getByRole('textbox', { name: 'Search weather locations' }).fill('smhi:71420');
  await page.getByRole('button', { name: 'Select all matching locations', exact: true }).click();
  await page.getByRole('button', { name: 'All candidate years at selected stations', exact: true }).click();
  await page.getByRole('checkbox', { name: 'Include future climate scenarios' }).check();
  await page.getByRole('button', { name: 'SSP2-4.5', exact: true }).click();
  await page.getByRole('figure', { name: 'Weather station map', exact: true }).scrollIntoViewIfNeeded();
  await expect(page.locator('.nb-weather-map canvas')).toBeVisible();
  await page.screenshot({ path: path.resolve('../docs/design/notebook-prototype/weather-map-desktop.png'), animations: 'disabled' });
  await page.getByRole('region', { name: 'Your weather selection', exact: true }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.resolve('../docs/design/notebook-prototype/weather-summary-desktop.png'), animations: 'disabled' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('figure', { name: 'Weather station map', exact: true }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.resolve('../docs/design/notebook-prototype/weather-map-mobile.png'), animations: 'disabled' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.getByRole('region', { name: 'Your weather selection', exact: true }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.resolve('../docs/design/notebook-prototype/weather-summary-mobile.png'), animations: 'disabled' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
