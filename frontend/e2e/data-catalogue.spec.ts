// SPDX-License-Identifier: MIT
import { expect, test, type Locator, type Page } from '@playwright/test';
import { mkdir, readFile } from 'node:fs/promises';
import type { CatalogueItem } from '../src/domain/types';

test.use({ launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } });
const snapshot = JSON.parse(await readFile(new URL('../src/data/catalogue-data.json', import.meta.url), 'utf8')) as { dataRevision: string; records: CatalogueItem[] };
const records = snapshot.records;
const source = records.find(record => record.kind === 'archetype' && record.sourceCatalogue?.classification?.archetypeId === 'mf_se02' && record.sourceCatalogue.classification.state === 'existing' && !record.sourceCatalogue.classification.variant)!;
const sourceWindow = records.find(record => record.kind === 'window')!;
const privateName = 'Alex · private Data archetype';

async function previewScreenshots(page: Page, preview: Locator) {
  await mkdir('test-results/screenshots', { recursive: true });
  for (const [name, width, height] of [['desktop', 1440, 1000], ['mobile', 390, 844]] as const) {
    await page.setViewportSize({ width, height });
    await preview.evaluate(element => { (document.activeElement as HTMLElement | null)?.blur(); element.scrollTop = 0; element.querySelector('.entity-dialog-content')?.scrollTo(0, 0); });
    await page.screenshot({ path: `test-results/screenshots/data-catalogue-${name}.png`, animations: 'disabled' });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
}

async function filterScreenshots(page: Page) {
  await mkdir('test-results/screenshots', { recursive: true });
  for (const [name, width, height] of [['desktop', 1440, 1000], ['mobile', 390, 844]] as const) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur(); window.scrollTo(0, 0); });
    await page.screenshot({ path: `test-results/screenshots/data-catalogue-filters-${name}.png`, animations: 'disabled', fullPage: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
}

test('browse pinned Data, inspect linked composition and source identities, and persist only private editable copies', async ({ page }, testInfo) => {
  test.setTimeout(90000);
  expect(source).toBeDefined(); expect(sourceWindow).toBeDefined();
  const browserErrors: string[] = [];
  page.on('pageerror', error => browserErrors.push(error.message));
  await page.route('https://**/*', route => route.abort());
  await page.goto('/login');
  await page.getByRole('button', { name: 'Login with Chalmers CID', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Welcome back, Alex.', exact: true })).toBeVisible();
  await page.goto('/materials');
  await expect(page.getByLabel('Catalogue library', { exact: true })).toHaveValue('data');
  const materials = page.getByRole('list', { name: 'Materials catalogue', exact: true });
  await expect(materials.locator(':scope > li')).toHaveCount(24);
  await expect(page.locator('.catalogue-result-count')).toContainText('109 records');
  await page.getByRole('button', { name: 'Next page', exact: true }).click();
  await expect(page).toHaveURL(url => url.searchParams.get('page') === '2');
  await expect(page.getByRole('button', { name: 'Previous page', exact: true })).toBeEnabled();

  await page.getByRole('button', { name: 'Construction Sets', exact: true }).click();
  const climate = page.getByLabel('Climate zone', { exact: true });
  await climate.selectOption('SE.Zone3');
  await expect(climate).toHaveValue('SE.Zone3');
  await expect(page).toHaveURL(url => url.searchParams.get('zone') === 'SE.Zone3');
  await expect(page.locator('.catalogue-result-count')).toContainText('95 records');
  await page.getByRole('button', { name: 'Archetypes', exact: true }).click();
  await expect(page).toHaveURL(url => !url.searchParams.has('zone'));
  await expect(climate).toHaveValue('all');
  const archetypes = records.filter(record => record.kind === 'archetype');
  const canonicalCount = archetypes.filter(record => !record.sourceCatalogue?.classification?.variant).length;
  const variants = page.getByRole('checkbox', { name: /Include source variants/ });
  await expect(variants).not.toBeChecked();
  await expect(page.locator('.catalogue-result-count')).toContainText(`${canonicalCount} records`);
  await variants.click();
  await expect(variants).toBeChecked();
  await expect(page.locator('.catalogue-result-count')).toContainText('97 records');
  const [unassignedZone] = await climate.selectOption({ label: 'Not assigned' });
  await expect(page).toHaveURL(url => url.searchParams.get('zone') === unassignedZone);
  await expect(page.locator('.catalogue-result-count')).toContainText(`${archetypes.length - canonicalCount} records`);
  for (const zone of ['SE.Zone1', 'SE.Zone2', 'SE.Zone3']) {
    await climate.selectOption(zone);
    await expect(climate).toHaveValue(zone);
    await expect(page).toHaveURL(url => url.searchParams.get('zone') === zone);
    await expect(page.locator('.catalogue-result-count')).toContainText(`${canonicalCount} records`);
  }
  const selectedZone = 'SE.Zone2';
  await climate.selectOption(selectedZone);
  await expect(climate).toHaveValue(selectedZone);
  const classification = source.sourceCatalogue!.classification!;
  await page.getByLabel('Building type', { exact: true }).selectOption(classification.category);
  await page.getByLabel('Construction era', { exact: true }).selectOption(classification.era);
  await page.getByLabel('Reference state', { exact: true }).selectOption(classification.state ?? 'single configuration');
  const expected = archetypes.filter(record => {
    const value = record.sourceCatalogue?.classification;
    return value?.category === classification.category && value.era === classification.era && value.state === classification.state && (value.climateZones ?? []).includes(selectedZone);
  });
  await expect(page.locator('.catalogue-result-count')).toContainText(`${expected.length} records`);
  await page.reload();
  await expect(variants).toBeChecked();
  await expect(page.getByLabel('Construction era', { exact: true })).toHaveValue(classification.era);
  await expect(climate).toHaveValue(selectedZone);
  await filterScreenshots(page);
  const catalogue = page.getByRole('list', { name: 'Archetypes catalogue', exact: true });
  const card = catalogue.locator(':scope > li').filter({ has: page.getByRole('button', { name: source.name, exact: true }) });
  await expect(card.getByRole('button', { name: `Edit ${source.name}`, exact: true })).toBeDisabled();
  await expect(card.getByRole('button', { name: `Delete ${source.name}`, exact: true })).toBeDisabled();
  await expect(card.getByText('EPSM Data · read-only', { exact: true })).toBeVisible();
  await card.getByRole('button', { name: source.name, exact: true }).click();
  await expect(page).toHaveURL(url => url.searchParams.get('zone') === selectedZone && url.searchParams.get('type') === classification.category && url.searchParams.get('era') === classification.era && url.searchParams.get('state') === classification.state);
  await expect(climate).toHaveValue(selectedZone);
  const openPreview = card.getByRole('button', { name: `Preview ${source.name}`, exact: true });
  await openPreview.click();
  let preview = page.getByRole('dialog', { name: `Preview ${source.name}`, exact: true });
  await expect(preview.getByRole('img', { name: `${source.name}: archetype envelope roles schematic`, exact: true })).toBeVisible();
  await expect(preview.getByRole('button', { name: `Edit ${source.name}`, exact: true })).toBeDisabled();
  await expect(preview.getByRole('button', { name: `Delete ${source.name}`, exact: true })).toBeDisabled();
  await expect(preview.getByText('Read-only EPSM Data definition. Duplicate to create an editable private prototype.', { exact: true })).toBeVisible();
  await expect(preview.getByText('Climate zones describe catalogue classification. Current constructions are shared across zones; weather is selected separately.', { exact: true })).toBeVisible();
  await expect(page).toHaveURL(url => url.searchParams.get('zone') === selectedZone);
  await preview.getByText('Pinned record identity', { exact: true }).click();
  await expect(preview.getByText(`Content SHA-256 · ${source.sourceCatalogue!.contentHash}`, { exact: true })).toBeVisible();
  await previewScreenshots(page, preview);
  await page.keyboard.press('Escape');
  await expect(preview).toHaveCount(0);
  // The selected record resumes in its mobile inspector when the full preview
  // closes. Focus belongs to that modal until the user closes the selection.
  const mobileInspector = page.getByRole('dialog', { name: 'Selected catalogue record', exact: true });
  await expect(mobileInspector).toBeVisible();
  await expect(mobileInspector.getByRole('button', { name: 'Close inspector', exact: true })).toBeFocused();
  await mobileInspector.getByRole('button', { name: 'Close inspector', exact: true }).click();
  await expect(mobileInspector).toHaveCount(0);
  await expect(page).toHaveURL(url => url.searchParams.get('zone') === selectedZone && !url.searchParams.has('selected'));
  await expect(climate).toHaveValue(selectedZone);
  await expect(card.getByRole('button', { name: source.name, exact: true })).toBeFocused();
  await page.setViewportSize({ width: 1440, height: 1000 });
  await openPreview.click();
  preview = page.getByRole('dialog', { name: `Preview ${source.name}`, exact: true });
  const downloadPromise = page.waitForEvent('download');
  await preview.getByRole('link', { name: 'Download native catalogue', exact: true }).click();
  const download = await downloadPromise;
  const nativePath = testInfo.outputPath('pinned-data-native.json');
  await download.saveAs(nativePath);
  const native = JSON.parse(await readFile(nativePath, 'utf8'));
  expect(native.dataRevision).toBe(snapshot.dataRevision); expect(native.entries).toHaveLength(97);
  expect(native.entries.every((entry: { native: { format_version: number } }) => entry.native.format_version === 4)).toBe(true);

  // Follow actual source references through the complete physical hierarchy.
  let current = source;
  for (const kind of ['construction-set', 'element', 'component', 'layer', 'material']) {
    const children = [...(current.references ?? []).map(reference => records.find(record => record.id === reference.id)), ...(current.materialSlots ?? []).map(slot => records.find(record => record.id === slot.materialId))].filter((record): record is CatalogueItem => !!record);
    const child = children.find(record => record.kind === kind)!;
    expect(child, `${current.name} should link a ${kind}`).toBeDefined();
    await preview.locator('.catalogue-relations').getByRole('button', { name: child.name, exact: true }).first().click();
    preview = page.getByRole('dialog', { name: `Preview ${child.name}`, exact: true });
    await expect(preview).toBeVisible();
    await expect(page).toHaveURL(url => !url.searchParams.has('zone'));
    if (kind === 'construction-set') await expect(climate).toHaveValue('all');
    await expect(preview.getByRole('img').first()).toBeVisible();
    await expect(preview.getByText('Native identity', { exact: true })).toBeVisible();
    if (kind === 'element') await expect(preview.getByText('Data nominal U-value (W/m²K)', { exact: true })).toBeVisible();
    if (kind === 'material') await expect(preview.getByRole('heading', { name: 'Physical properties', exact: true })).toBeVisible();
    current = child;
  }

  await page.goto(`/materials?tab=archetype&library=data&q=${encodeURIComponent(source.name)}`);
  await catalogue.getByRole('button', { name: `Preview ${source.name}`, exact: true }).click();
  preview = page.getByRole('dialog', { name: `Preview ${source.name}`, exact: true });
  await preview.getByRole('button', { name: `Duplicate ${source.name}`, exact: true }).click();
  let editor = page.getByRole('dialog', { name: `Edit ${source.name} · copy`, exact: true });
  await expect(editor).toBeVisible();
  await expect(page.getByLabel('Catalogue library', { exact: true })).toHaveValue('workspace');
  await expect(climate.locator(`option[value="${selectedZone}"]`)).toHaveCount(0);
  await editor.getByLabel('Name · required', { exact: true }).fill(privateName);
  await editor.getByLabel('Description & assumptions', { exact: true }).fill('A private prototype; no building application or scientific result is implied.');
  await editor.getByRole('button', { name: 'Save definition', exact: true }).click();
  preview = page.getByRole('dialog', { name: `Preview ${privateName}`, exact: true });
  await expect(preview.getByText('Private prototype derived from EPSM Data.', { exact: false })).toBeVisible();
  await expect(preview.getByRole('button', { name: `Edit ${privateName}`, exact: true })).toBeEnabled();
  const privateUrl = page.url();
  await page.reload();
  await catalogue.getByRole('button', { name: `Edit ${privateName}`, exact: true }).click();
  editor = page.getByRole('dialog', { name: `Edit ${privateName}`, exact: true });
  await expect(editor.getByLabel('Description & assumptions', { exact: true })).toHaveValue('A private prototype; no building application or scientific result is implied.');
  await editor.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.goto(`/materials?tab=archetype&library=data&q=${encodeURIComponent(source.name)}`);
  await expect(catalogue.getByRole('button', { name: source.name, exact: true })).toBeVisible();
  await expect(catalogue.getByRole('button', { name: privateName, exact: true })).toHaveCount(0);
  await expect(catalogue.getByRole('button', { name: `Edit ${source.name}`, exact: true })).toBeDisabled();

  await page.goto(`/materials?tab=window&library=data&q=${encodeURIComponent(sourceWindow.sourceCatalogue!.nativeId)}`);
  await page.getByRole('list', { name: 'Windows catalogue', exact: true }).getByRole('button', { name: `Preview ${sourceWindow.name}`, exact: true }).click();
  preview = page.getByRole('dialog', { name: `Preview ${sourceWindow.name}`, exact: true });
  await expect(preview.getByRole('heading', { name: 'Whole-window performance', exact: true })).toBeVisible();
  await expect(preview.getByText('Carbon is unavailable.', { exact: false })).toBeVisible();
  await page.goto('/materials?tab=glazing&library=data');
  await expect(page.getByRole('heading', { name: 'No raw glazing materials in this Data release', exact: true })).toBeVisible();
  await expect(page.getByText('It does not supply a pane-material library or infer pane layers.', { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Create workspace glazing', exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'User menu', exact: true }).click();
  await page.getByRole('button', { name: 'Preferences', exact: true }).click();
  await page.getByLabel('Switch demo account').selectOption({ label: 'Sam Berg' });
  await expect(page.getByRole('heading', { name: 'Welcome back, Sam.', exact: true })).toBeVisible();
  await page.goto(privateUrl);
  await expect(catalogue.getByRole('button', { name: privateName, exact: true })).toHaveCount(0);
  await expect(page.getByRole('complementary', { name: 'Selected catalogue record' })).toHaveCount(0);
  await page.getByRole('button', { name: 'User menu', exact: true }).click();
  await page.getByRole('button', { name: 'Preferences', exact: true }).click();
  await page.getByLabel('Switch demo account').selectOption({ label: 'Alex Lind' });
  await expect(page.getByRole('heading', { name: 'Welcome back, Alex.', exact: true })).toBeVisible();
  await page.goto(privateUrl);
  await expect(catalogue.getByRole('button', { name: privateName, exact: true })).toBeVisible();
  expect(browserErrors).toEqual([]);
});
