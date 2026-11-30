// SPDX-License-Identifier: MIT
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

test.beforeEach(() => {
  expect(process.env.EPSM_STUDIO_OWNER_PYTHON,
    'Building export acceptance requires the compatible public owner environment.').toBeTruthy();
});

const chapter = (page: Page, name: RegExp) => page.getByRole('navigation', { name: 'Study chapters', exact: true }).getByRole('link', { name });

async function start(page: Page, training = false) {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Login with Chalmers CID', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login(?:$|\?)/);
  await page.goto('/projects/demo-alex-landala/studies/new');
  await page.getByRole('button', { name: training ? /^Explore\b/ : /^Assess\b/ }).click();
  await page.getByRole('button', { name: training ? /^Training data\b/ : /^Fixed assessment\b/ }).click();
  await chapter(page, /Buildings & reference/).click();
}

async function exportedOwnerCheck(page: Page, info: TestInfo) {
  await chapter(page, /\bReview\b/).click();
  await page.getByText('Reproducibility & owner documents', { exact: true }).click();
  const studyDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download study specification', exact: true }).click();
  const studyPath = info.outputPath('building-study.json');
  await (await studyDownload).saveAs(studyPath);
  const workflowDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download workflow specification', exact: true }).click();
  const workflowPath = info.outputPath('building-workflow.json');
  await (await workflowDownload).saveAs(workflowPath);
  const study = JSON.parse(await readFile(studyPath, 'utf8'));
  const workflow = JSON.parse(await readFile(workflowPath, 'utf8'));
  expect(study.workflow).toEqual(workflow);
  const checked = spawnSync('python3', [path.resolve('scripts/check-notebook-roundtrip.py'), '--study', studyPath, '--workflow', workflowPath], {
    encoding: 'utf8', env: process.env,
  });
  expect(checked.status, checked.stderr || checked.stdout).toBe(0);
  expect(JSON.parse(checked.stdout)).toMatchObject({ status: 'passed', composedSchema: 'passed', engineExecuted: false, previewExecuted: false, planPrepared: false });
  return { study, workflow };
}

// A footprint family is an authoring convenience over the same complete owner
// Building document. Actual browser downloads, not test-produced JSON, pass the
// existing StudySpec, WorkflowSpec and complete Building readers above.
for (const shape of [
  { id: 'rectangle', label: 'Rectangle', vertices: 4 },
  { id: 'l-shape', label: 'L-shape', vertices: 6 },
  { id: 'u-shape', label: 'U-shape', vertices: 8 },
  { id: 't-shape', label: 'T-shape', vertices: 8 },
  { id: 'h-shape', label: 'H-shape', vertices: 12 },
  { id: 'courtyard', label: 'Courtyard', vertices: 4 },
  { id: 'multipart', label: 'Multipart', vertices: 4 },
]) {
  test(`${shape.label} can be dimensioned and exported as a complete owner Building`, async ({ page }, info) => {
    await start(page);
    await page.getByRole('button', { name: 'Create building model', exact: true }).click();
    await page.getByRole('button', { name: shape.label, exact: true }).click();
    await page.getByLabel('Length (m)', { exact: true }).fill('24');
    await page.getByLabel('Width (m)', { exact: true }).fill('16');
    await page.getByLabel('Storeys', { exact: true }).fill('4');
    await page.getByLabel('Floor-to-floor height (m)', { exact: true }).fill('3');
    await page.getByLabel('Orientation (deg)', { exact: true }).fill('15');
    await page.getByRole('button', { name: 'Add building', exact: true }).click();
    await expect(page.locator('.nb-save')).toContainText('Saved in this browser');
    const { workflow } = await exportedOwnerCheck(page, info);
    expect(workflow.subjects).toHaveLength(2);
    const geometry = workflow.subjects[1].building.building.geometry;
    const main = geometry.parts.find((part: { identifier: string }) => part.identifier === 'main');
    expect(main.footprint.exterior).toHaveLength(shape.vertices);
    const xs = main.footprint.exterior.map((point: number[]) => point[0]);
    const ys = main.footprint.exterior.map((point: number[]) => point[1]);
    expect(Math.max(...xs) - Math.min(...xs)).toBe(24);
    expect(Math.max(...ys) - Math.min(...ys)).toBe(16);
    expect(main.storey_elevations_m).toEqual([0, 3, 6, 9, 12]);
    expect(geometry.orientation_deg).toBe(15);
    expect(geometry.roof.shape).toBe('flat');
    if (shape.id === 'courtyard') expect(main.footprint.holes).toHaveLength(1);
    if (shape.id === 'multipart') expect(geometry.parts).toHaveLength(2);
  });
}

for (const roof of [
  { id: 'mono_pitch', label: 'Mono-pitch' },
  { id: 'gable', label: 'Gable' },
  { id: 'hip', label: 'Hip' },
]) {
  test(`${roof.label} is a separate roof choice in a browser-authored owner export`, async ({ page }, info) => {
    await start(page);
    await page.getByRole('button', { name: 'Create building model', exact: true }).click();
    await page.getByRole('button', { name: 'Rectangle', exact: true }).click();
    await page.getByRole('button', { name: roof.label, exact: true }).click();
    await page.getByLabel('Roof pitch (deg)', { exact: true }).fill('25');
    if (roof.id === 'hip') await expect(page.getByLabel('Roof direction (deg)', { exact: true })).toHaveCount(0);
    else await page.getByLabel('Roof direction (deg)', { exact: true }).fill('120');
    await page.getByRole('button', { name: 'Add building', exact: true }).click();
    await expect(page.locator('.nb-save')).toContainText('Saved in this browser');
    const { workflow } = await exportedOwnerCheck(page, info);
    expect(workflow.subjects[1].building.building.geometry.roof).toMatchObject({ shape: roof.id, pitch_deg: 25, topology: 'cold_attic' });
    expect(workflow.subjects[1].building.building.geometry.roof.direction_deg).toBe(roof.id === 'hip' ? null : 120);
  });
}

test('opening the expanded picker leaves the training subjects, packages and protocol untouched', async ({ page }, info) => {
  await start(page, true);
  await expect(page.getByRole('button', { name: 'Customize a copy', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Create building model', exact: true })).toHaveCount(0);
  await page.reload();
  const { study, workflow } = await exportedOwnerCheck(page, info);
  const original = JSON.parse(await readFile(path.resolve('public/study-authoring/notebook/studies/training-pilot.study.json'), 'utf8'));
  expect(workflow.subjects).toEqual(original.workflow.subjects);
  expect(workflow.parameters).toEqual(original.workflow.parameters);
  expect(workflow.sampling).toEqual(original.workflow.sampling);
  expect(workflow.weather).toEqual(original.workflow.weather);
  expect(workflow.engines).toEqual(original.workflow.engines);
  expect(study.protocol).toEqual(original.protocol);
});

test('custom geometry is authored in a separate copy without changing the training exercise', async ({ page }, info) => {
  await start(page, true);
  const originalUrl = page.url();
  await page.getByRole('button', { name: 'Customize a copy', exact: true }).click();
  await expect(page).not.toHaveURL(originalUrl);
  await page.getByRole('button', { name: 'Create building model', exact: true }).click();
  await page.getByRole('group', { name: 'Footprint shape', exact: true }).getByRole('button', { name: 'T-shape', exact: true }).click();
  await page.getByRole('button', { name: 'Add building', exact: true }).click();
  await expect(page.locator('.nb-save')).toContainText('Saved in this browser');
  const custom = await exportedOwnerCheck(page, info);
  expect(custom.workflow.subjects).toHaveLength(4);
  expect(custom.study.protocol.expected_building_designs).toBeUndefined();
  expect(custom.study.protocol.expected_evaluations).toBeUndefined();
  await page.goto(originalUrl);
  const retained = await exportedOwnerCheck(page, info);
  const original = JSON.parse(await readFile(path.resolve('public/study-authoring/notebook/studies/training-pilot.study.json'), 'utf8'));
  expect(retained.workflow.subjects).toEqual(original.workflow.subjects);
  expect(retained.workflow.parameters).toEqual(original.workflow.parameters);
  expect(retained.study.protocol).toEqual(original.protocol);
});

test('Pocket CAD geometry previews and building controls fit mobile and work from the keyboard', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 1024 });
  await start(page);
  await page.getByRole('button', { name: 'Create building model', exact: true }).click();
  const tShape = page.getByRole('group', { name: 'Footprint shape', exact: true }).getByRole('button', { name: 'T-shape', exact: true });
  await tShape.focus();
  await tShape.press('Space');
  await expect(tShape).toHaveAttribute('aria-pressed', 'true');
  const preview = page.getByRole('figure', { name: 'Building geometry preview', exact: true }).filter({ has: page.getByRole('button', { name: 'Plan', exact: true }) });
  await expect(preview).toBeVisible();
  await preview.getByRole('button', { name: 'Plan', exact: true }).focus();
  await page.keyboard.press('Space');
  await expect(preview.getByRole('img', { name: /plan projected from owner geometry/ })).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: info.outputPath('building-picker-desktop.png'), animations: 'disabled' });
  await page.screenshot({ path: path.resolve('../docs/design/notebook-prototype/buildings-picker-desktop.png'), animations: 'disabled' });
  await preview.getByRole('button', { name: 'Isometric', exact: true }).click();
  await expect(preview.getByRole('img', { name: /isometric projection of owner geometry/ })).toBeVisible();
  await preview.screenshot({ path: path.resolve('../docs/design/notebook-prototype/buildings-picker-owner-preview.png'), animations: 'disabled' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: info.outputPath('building-picker-mobile.png'), animations: 'disabled', fullPage: true });
  await page.screenshot({ path: path.resolve('../docs/design/notebook-prototype/buildings-picker-mobile.png'), animations: 'disabled', fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('an empty dimension recovers after reload without becoming a zero-valued scientific input', async ({ page }, info) => {
  await start(page);
  await page.getByRole('button', { name: 'Create building model', exact: true }).click();
  await page.getByLabel('Length (m)', { exact: true }).fill('');
  await expect(page.locator('.nb-save')).toContainText('Saved in this browser');
  await page.reload();
  await page.getByRole('button', { name: 'Create building model', exact: true }).click();
  await expect(page.getByLabel('Length (m)', { exact: true })).toHaveValue('');
  await expect(page.getByRole('button', { name: 'Add building', exact: true })).toBeDisabled();
  const { workflow } = await exportedOwnerCheck(page, info);
  expect(workflow.subjects).toHaveLength(1);
  const library = JSON.parse(await readFile(path.resolve('public/study-authoring/notebook-library.json'), 'utf8'));
  const original = JSON.parse(await readFile(path.resolve('public', library.buildings[0].subjectUrl.slice(1)), 'utf8'));
  expect(workflow.subjects[0]).toEqual(original);
});

test('an existing building recovers dimension edits and applies them through its owner', async ({ page }, info) => {
  await start(page);
  const library = JSON.parse(await readFile(path.resolve('public/study-authoring/notebook-library.json'), 'utf8'));
  const original = JSON.parse(await readFile(path.resolve('public', library.buildings[0].subjectUrl.slice(1)), 'utf8'));
  const edit = () => page.getByRole('button', { name: `Edit building ${original.id}`, exact: true });
  await edit().click();
  await page.getByText('Sharing, applicability & owner definition', { exact: true }).click();
  await expect(page.getByLabel('Building sharing group', { exact: true })).toHaveValue(original.group ?? '');
  await page.getByLabel('Building sharing group', { exact: true }).fill('');
  await page.getByLabel('Length (m)', { exact: true }).fill('28');
  await page.getByLabel('Storeys', { exact: true }).fill('5');
  await page.getByLabel('Floor-to-floor height (m)', { exact: true }).fill('3.1');
  await expect(page.locator('.nb-save')).toContainText('Saved in this browser');
  await page.reload();
  await edit().click();
  await expect(page.getByLabel('Length (m)', { exact: true })).toHaveValue('28');
  await expect(page.getByLabel('Storeys', { exact: true })).toHaveValue('5');
  await page.getByRole('button', { name: 'Apply building changes', exact: true }).click();
  await expect(page.locator('.nb-save')).toContainText('Saved in this browser');
  const { workflow } = await exportedOwnerCheck(page, info);
  expect(workflow.subjects).toHaveLength(1);
  const subject = workflow.subjects[0];
  expect(subject.id).toBe(original.id);
  expect(subject.group).toBeNull();
  const geometry = subject.building.building.geometry;
  const main = geometry.parts.find((part: { identifier: string }) => part.identifier === 'main');
  expect(main.storey_elevations_m).toHaveLength(6);
  expect(main.storey_elevations_m[5]).toBeCloseTo(15.5);
  const xs = main.footprint.exterior.map((point: number[]) => point[0]);
  expect(Math.max(...xs) - Math.min(...xs)).toBe(28);
  for (const key of ['construction_set', 'operation', 'hvac']) expect(subject.building.building[key]).toEqual(original.building.building[key]);
});

test('owner rejection of an oversized courtyard retains the applied complete building', async ({ page }, info) => {
  await start(page);
  const library = JSON.parse(await readFile(path.resolve('public/study-authoring/notebook-library.json'), 'utf8'));
  const original = JSON.parse(await readFile(path.resolve('public', library.buildings[0].subjectUrl.slice(1)), 'utf8'));
  await page.getByRole('button', { name: `Edit building ${original.id}`, exact: true }).click();
  await page.getByRole('button', { name: 'Courtyard', exact: true }).click();
  await page.getByLabel('Courtyard length (m)', { exact: true }).fill('40');
  await expect(page.getByRole('alert')).toContainText('courtyard must fit strictly inside');
  await expect(page.getByRole('button', { name: 'Apply building changes', exact: true })).toBeDisabled();
  const { workflow } = await exportedOwnerCheck(page, info);
  expect(workflow.subjects).toEqual([original]);
});
