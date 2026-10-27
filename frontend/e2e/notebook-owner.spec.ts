// SPDX-License-Identifier: MIT
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

test.beforeEach(async () => {
  expect(process.env.EPSM_STUDIO_OWNER_PYTHON, 'Set EPSM_STUDIO_OWNER_PYTHON to the compatible installed owner environment; this gate is mandatory.').toBeTruthy();
});

async function start(page: Page, entry: string, preset: string) {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Login with Chalmers CID', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login(?:$|\?)/);
  await page.goto('/projects/demo-alex-landala/studies/new');
  await page.getByRole('button', { name: new RegExp(`^${entry}\\b`) }).click();
  await page.getByRole('button', { name: new RegExp(`^${preset}\\b`) }).click();
  await expect(page.getByRole('navigation', { name: 'Study chapters', exact: true })).toBeVisible();
}

async function exportedOwnerCheck(page: Page, testInfo: TestInfo) {
  await page.getByRole('navigation', { name: 'Study chapters', exact: true }).getByRole('link', { name: /\bReview\b/ }).click();
  await page.getByText('Reproducibility & owner documents', { exact: true }).click();
  const studyDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download study specification', exact: true }).click();
  const studyPath = testInfo.outputPath('browser-study.json');
  await (await studyDownload).saveAs(studyPath);
  const workflowDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download workflow specification', exact: true }).click();
  const workflowPath = testInfo.outputPath('browser-workflow.json');
  await (await workflowDownload).saveAs(workflowPath);
  const study = JSON.parse(await readFile(studyPath, 'utf8'));
  const workflow = JSON.parse(await readFile(workflowPath, 'utf8'));
  expect(study.format).toBe('epsm-study-spec/1');
  expect(workflow.format).toBe('epsm-workflow/1');
  expect(study.workflow).toEqual(workflow);
  const checked = spawnSync('python3', [path.resolve('scripts/check-notebook-roundtrip.py'), '--study', studyPath, '--workflow', workflowPath], {
    encoding: 'utf8', env: process.env,
  });
  expect(checked.status, checked.stderr || checked.stdout).toBe(0);
  const receipt = JSON.parse(checked.stdout);
  expect(receipt).toMatchObject({ status: 'passed', composedSchema: 'passed', engineExecuted: false, previewExecuted: false, planPrepared: false });
  return { study, workflow, receipt };
}

test('actual training notebook downloads pass mandatory public owner readers', async ({ page }, testInfo) => {
  const requests: string[] = [];
  await page.route('https://**/*', route => route.abort());
  page.on('request', request => requests.push(new URL(request.url()).pathname));
  await start(page, 'Explore', 'Training data');
  const { workflow, receipt } = await exportedOwnerCheck(page, testInfo);
  expect(workflow.subjects).toHaveLength(3);
  expect(workflow.parameters.find((item: { binding: string }) => item.binding === 'hvac.airflow').choices).toHaveLength(12);
  expect(workflow.parameters.find((item: { binding: string }) => item.binding === 'envelope.construction_set').choices).toHaveLength(4);
  expect(workflow.parameters.find((item: { binding: string }) => item.binding === 'operation.occupancy_fraction').choices).toHaveLength(2);
  expect(workflow.weather).toHaveLength(5);
  expect(receipt.publicReaders).toMatchObject({ buildings: 3, airflow: 12, schedules: 2 });
  expect(requests.filter(url => /hourly[^/]*\.csv$|\/results\/.*\/data\//.test(url))).toEqual([]);
});

for (const setup of [
  { entry: 'Assess', preset: 'Fixed assessment', method: 'explicit' },
  { entry: 'Compare', preset: 'Compare constructions', method: 'grid' },
  { entry: 'Explore', preset: 'Your own input effects', method: 'lhs' },
  { entry: 'Explore', preset: 'Independent input uncertainty', method: 'monte_carlo' },
]) {
  test(`${setup.preset} browser exports retain a valid composed owner base`, async ({ page }, testInfo) => {
    await page.route('https://**/*', route => route.abort());
    await start(page, setup.entry, setup.preset);
    const { workflow, receipt } = await exportedOwnerCheck(page, testInfo);
    expect(workflow.sampling.method).toBe(setup.method);
    expect(receipt.publicReaders.buildings).toBe(1);
  });
}

for (const setup of [
  { entry: 'Compare', preset: 'Your own scenarios' },
  { entry: 'Compare', preset: 'Compare window packages' },
  { entry: 'Compare', preset: 'Compare weather' },
  { entry: 'Compare', preset: 'Compare engines' },
  { entry: 'Compare', preset: 'Compare occupancy profiles' },
  { entry: 'Explore', preset: 'Occupancy uncertainty' },
  { entry: 'Explore', preset: 'Infiltration uncertainty' },
  { entry: 'Explore', preset: 'Material uncertainty' },
]) {
  test(`${setup.preset} exports its declared owner inputs without invented alternatives`, async ({ page }, testInfo) => {
    await page.route('https://**/*', route => route.abort());
    await start(page, setup.entry, setup.preset);
    const { workflow } = await exportedOwnerCheck(page, testInfo);
    const parameters = workflow.parameters as { binding: string; choices?: unknown[]; min?: number; max?: number; distribution?: { kind: string } }[];
    if (setup.entry === 'Compare') expect(workflow.baseline).toBe(false);
    if (setup.preset === 'Your own scenarios') expect(workflow.scenarios).toEqual([]);
    if (setup.preset === 'Compare window packages') {
      expect(parameters.find(item => item.binding === 'envelope.construction_set')?.choices).toHaveLength(4);
      expect(parameters.some(item => item.binding === 'facade.glazing')).toBe(false);
    }
    if (setup.preset === 'Compare weather') {
      expect(workflow.weather).toHaveLength(5);
      expect(parameters).toEqual([]);
    }
    if (setup.preset === 'Compare engines') expect(workflow.engines).toEqual(['epsm_rc', 'energyplus']);
    if (setup.preset === 'Compare occupancy profiles') expect(parameters.find(item => item.binding === 'operation.occupancy_fraction')?.choices).toHaveLength(2);
    if (setup.preset === 'Occupancy uncertainty') expect(parameters.find(item => item.binding === 'operation.occupant_density_per_m2')).toMatchObject({ min: .012, max: .022, distribution: { kind: 'uniform' } });
    if (setup.preset === 'Infiltration uncertainty') expect(parameters.find(item => item.binding === 'hvac.airflow.envelope_infiltration_ach')).toMatchObject({ min: .1, max: 1, distribution: { kind: 'uniform' } });
    if (setup.preset === 'Material uncertainty') {
      expect(parameters).toEqual([]);
      await expect(page.getByRole('button', { name: /^Accept authoring review/ })).toBeDisabled();
    }
  });
}

test('uncertainty controls author an owner-valid normal scalar range and integer choices without JSON', async ({ page }, testInfo) => {
  await start(page, 'Explore', 'Independent input uncertainty');
  await page.getByRole('navigation', { name: 'Study chapters', exact: true }).getByRole('link', { name: /Inputs & changes/ }).click();
  await page.getByRole('button', { name: 'Add input', exact: true }).click();
  await page.getByRole('button', { name: /^Above-ground storeys\b/ }).click();
  await page.getByRole('button', { name: 'Compare choices', exact: true }).click();
  await page.getByLabel(/^Finite choices/).fill('2, 3, 5');
  await page.getByRole('button', { name: 'Apply input', exact: true }).click();
  await expect(page.locator('.nb-save')).toContainText('Saved in this browser');
  await page.getByRole('button', { name: 'Add input', exact: true }).click();
  await page.getByRole('button', { name: /^Heating setpoint\b/ }).first().click();
  await page.getByRole('button', { name: 'Vary a range', exact: true }).click();
  await page.getByLabel(/^Minimum/).fill('19');
  await page.getByLabel(/^Maximum/).fill('23');
  await page.getByRole('combobox', { name: 'Distribution', exact: true }).selectOption('normal');
  await page.getByLabel('Mean', { exact: true }).fill('21');
  await page.getByLabel('Standard deviation', { exact: true }).fill('0.75');
  await page.getByRole('button', { name: 'Apply input', exact: true }).click();
  await expect(page.locator('.nb-save')).toContainText('Saved in this browser');
  const { workflow } = await exportedOwnerCheck(page, testInfo);
  expect(workflow.parameters.find((item: { binding: string }) => item.binding === 'geometry.storeys')).toMatchObject({ kind: 'integer', unit: '1', choices: [2, 3, 5], distribution: { kind: 'discrete' } });
  expect(workflow.parameters.find((item: { binding: string }) => item.binding === 'operation.heating_setpoint')).toMatchObject({ kind: 'continuous', unit: 'degC', min: 19, max: 23, distribution: { kind: 'normal', mean: 21, std: .75 } });
});

test('a student adds a complete named alternative without requesting a reference', async ({ page }, testInfo) => {
  await start(page, 'Compare', 'Your own scenarios');
  await page.getByRole('navigation', { name: 'Study chapters', exact: true }).getByRole('link', { name: /Inputs & changes/ }).click();
  await page.getByText('Add a named physical alternative', { exact: true }).click();
  await page.getByLabel('Alternative name', { exact: true }).fill('Compact L alternative');
  await page.getByRole('combobox', { name: 'Complete alternative model', exact: true }).selectOption('l-shape');
  await page.getByRole('button', { name: 'Add complete alternative', exact: true }).click();
  await expect(page.locator('.nb-save')).toContainText('Saved in this browser');
  const { workflow, receipt } = await exportedOwnerCheck(page, testInfo);
  expect(workflow.baseline).toBe(false);
  expect(workflow.scenarios).toHaveLength(1);
  expect(workflow.scenarios[0]).toMatchObject({ id: 'Compact L alternative', subject: workflow.subjects[0].id, building: { format: 'epsm-building-1' } });
  expect(workflow.scenarios[0].building.lineage.stages).toEqual([]);
  expect(receipt.publicReaders).toMatchObject({ buildings: 2, constructionSets: 2 });
});

test('editing finite fabric choices retains the complete coupled construction values', async ({ page }, testInfo) => {
  await start(page, 'Compare', 'Compare constructions');
  await page.getByRole('navigation', { name: 'Study chapters', exact: true }).getByRole('link', { name: /Inputs & changes/ }).click();
  await page.getByRole('button', { name: 'Add input', exact: true }).click();
  await page.getByRole('button', { name: /^Fabric package\b/ }).first().click();
  const editor = page.locator('.nb-focus-input');
  await editor.getByRole('button', { name: 'Compare choices', exact: true }).click();
  await editor.getByRole('checkbox', { name: /^Fabric package 2\b/ }).uncheck();
  await editor.getByRole('checkbox', { name: /^Fabric package 3\b/ }).uncheck();
  await editor.getByRole('button', { name: 'Apply input', exact: true }).click();
  await expect(page.locator('.nb-save')).toContainText('Saved in this browser');
  const { workflow, receipt } = await exportedOwnerCheck(page, testInfo);
  const parameter = workflow.parameters.find((item: { binding: string }) => item.binding === 'envelope.construction_set');
  const library = JSON.parse(await readFile(path.resolve('public/study-authoring/notebook-library.json'), 'utf8'));
  expect(parameter).toMatchObject({ kind: 'categorical', unit: 'native' });
  expect(parameter.choices).toEqual([library.fabric[0].value, library.fabric[3].value]);
  expect(workflow.baseline).toBe(false);
  expect(receipt.publicReaders.constructionSets).toBe(3);
});

test('a student authors a complete daily schedule while retaining the training sampling scope', async ({ page }, testInfo) => {
  await start(page, 'Explore', 'Training data');
  await page.getByRole('navigation', { name: 'Study chapters', exact: true }).getByRole('link', { name: /Inputs & changes/ }).click();
  await page.getByRole('button', { name: 'Add input', exact: true }).click();
  await page.getByRole('button', { name: /^Occupancy schedule\b/ }).first().click();
  await page.getByText('Author a daily occupancy profile', { exact: true }).click();
  await page.getByLabel('Schedule source / assumption', { exact: true }).fill('Class exercise occupancy assumption');
  await page.getByLabel('Daily occupancy at 00:00', { exact: true }).fill('0.4');
  await page.getByLabel('Daily occupancy at 23:00', { exact: true }).fill('0.75');
  await page.getByRole('button', { name: 'Apply daily schedule', exact: true }).click();
  await expect(page.locator('.nb-save')).toContainText('Saved in this browser');
  const { workflow, receipt } = await exportedOwnerCheck(page, testInfo);
  const parameter = workflow.parameters.find((item: { binding: string }) => item.binding === 'operation.occupancy_fraction');
  expect(parameter.scope).toBe('per_building');
  expect(parameter.choices).toHaveLength(3);
  const daily = parameter.choices[2];
  expect(daily.values).toHaveLength(24);
  expect(daily.values[0]).toBe(.4);
  expect(daily.values[1]).toBe(1);
  expect(daily.values[23]).toBe(.75);
  expect(daily).toMatchObject({ source: 'Class exercise occupancy assumption', weekday_values: null, annual_values: null, calendar_year: null, periods: [] });
  const library = JSON.parse(await readFile(path.resolve('public/study-authoring/notebook-library.json'), 'utf8'));
  expect(parameter.choices.slice(0, 2)).toEqual(library.schedules.map((choice: { value: unknown }) => choice.value));
  expect(receipt.publicReaders.schedules).toBe(3);
});

test('woodfibre preset exports complete physical alternatives without renovation history', async ({ page }, testInfo) => {
  await start(page, 'Compare', 'Compare insulation materials');
  const { workflow, receipt } = await exportedOwnerCheck(page, testInfo);
  expect(receipt.publicReaders).toMatchObject({ buildings: 2, constructionSets: 2 });
  expect(workflow.baseline).toBe(true);
  expect(workflow.scenarios).toHaveLength(1);
  expect(workflow.scenarios[0].building.lineage.stages).toEqual([]);
  expect(workflow.scenarios[0].building.baseline_inventory).toBeNull();
});

test('full training authoring export updates protocol counts without expanding or executing cases', async ({ page }, testInfo) => {
  await start(page, 'Explore', 'Training data');
  await page.getByRole('navigation', { name: 'Study chapters', exact: true }).getByRole('link', { name: /Experiment design/ }).click();
  await page.getByRole('button', { name: /^Full.*2,000 per shape/ }).click();
  await expect(page.locator('.nb-save')).toContainText('Saved in this browser');
  const { study, workflow } = await exportedOwnerCheck(page, testInfo);
  expect(workflow.sampling.samples).toBe(2000);
  expect(study.protocol.expected_building_designs).toBe(6000);
  expect(study.protocol.expected_evaluations).toBe(60000);
});
