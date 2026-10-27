// SPDX-License-Identifier: MIT
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

test.beforeEach(() => expect(process.env.EPSM_STUDIO_OWNER_PYTHON, 'Geometry variant exports require the compatible public owner environment.').toBeTruthy());
const chapter = (page: Page, name: RegExp) => page.getByRole('navigation', { name: 'Study chapters', exact: true }).getByRole('link', { name });
async function start(page: Page, training = false) {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Login with Chalmers CID', exact: true }).click();
  await expect(page).toHaveURL(/\/home$/);
  await page.goto('/projects/demo-alex-landala/studies/new');
  await page.getByRole('button', { name: /^Explore / }).click();
  await page.getByRole('button', { name: training ? /^Training data / : /^Your own input effects / }).click();
  await expect(page).toHaveURL(/\/question$/);
  await chapter(page, /Buildings & reference/).click();
}
async function exportedOwnerCheck(page: Page, info: TestInfo, prefix = 'variant') {
  await chapter(page, /\bReview\b/).click();
  await page.getByText('Reproducibility & owner documents', { exact: true }).click();
  const studyDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download study specification', exact: true }).click();
  const studyPath = info.outputPath(`${prefix}-study.json`); await (await studyDownload).saveAs(studyPath);
  const workflowDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download workflow specification', exact: true }).click();
  const workflowPath = info.outputPath(`${prefix}-workflow.json`); await (await workflowDownload).saveAs(workflowPath);
  const study = JSON.parse(await readFile(studyPath, 'utf8')), workflow = JSON.parse(await readFile(workflowPath, 'utf8'));
  expect(study.workflow).toEqual(workflow);
  const receipt = spawnSync('python3', [path.resolve('scripts/check-notebook-roundtrip.py'), '--study', studyPath, '--workflow', workflowPath], { encoding: 'utf8', env: process.env });
  expect(receipt.status, receipt.stderr || receipt.stdout).toBe(0);
  expect(JSON.parse(receipt.stdout)).toMatchObject({ status: 'passed', composedSchema: 'passed', engineExecuted: false, previewExecuted: false, planPrepared: false });
  return { study, workflow };
}
const panel = (page: Page) => page.getByRole('region', { name: 'Footprint and roof variant editor', exact: true });

test('geometry choices compile four owner-compatible footprint and roof pairs while preserving training-copy inputs', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 1024 });
  await start(page, true);
  const originalUrl = page.url();
  await page.getByRole('button', { name: 'Customize a copy', exact: true }).click();
  await expect(page).not.toHaveURL(originalUrl);
  await page.getByRole('button', { name: 'Footprint & roof variants', exact: true }).click();
  const editor = panel(page);
  await editor.getByRole('checkbox', { name: 'L-shape', exact: true }).check();
  await editor.getByRole('checkbox', { name: 'Gable', exact: true }).check();
  await editor.getByRole('button', { name: 'Check combinations', exact: true }).click();
  await expect(editor.getByRole('button', { name: 'Apply compatible variants', exact: true })).toBeEnabled();
  await expect(editor.getByRole('button', { name: /^Inspect (Rectangle|L-shape) · (Flat|Gable)$/ })).toHaveCount(4);
  await expect(editor.getByRole('checkbox', { name: /Use only the compatible/ })).toHaveCount(0);
  const matrix = editor.locator('.nb-variants-matrix-scroll');
  await matrix.evaluate(element => element.scrollIntoView({ block: 'center' }));
  await matrix.screenshot({ path: path.resolve('../docs/design/notebook-prototype/building-variants-matrix-desktop.png'), animations: 'disabled' });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: path.resolve('../docs/design/notebook-prototype/building-variants-desktop.png'), animations: 'disabled', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await matrix.evaluate(element => element.scrollIntoView({ block: 'center' }));
  await matrix.screenshot({ path: path.resolve('../docs/design/notebook-prototype/building-variants-matrix-mobile.png'), animations: 'disabled' });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: path.resolve('../docs/design/notebook-prototype/building-variants-mobile.png'), animations: 'disabled', fullPage: true });
  await editor.getByRole('button', { name: 'Apply compatible variants', exact: true }).click();
  await expect(editor).toHaveCount(0);
  await expect(page.locator('.nb-save')).toContainText('Saved in this browser');
  const { workflow, study } = await exportedOwnerCheck(page, info);
  const original = JSON.parse(await readFile(path.resolve('public/study-authoring/notebook/studies/training-pilot.study.json'), 'utf8'));
  const parameter = workflow.parameters.find((input: { binding: string }) => input.binding === 'geometry.parts');
  expect(parameter).toMatchObject({ kind: 'categorical', unit: 'native', scope: 'per_building', selector: { subjects: ['rectangle'] } });
  expect(parameter.choices).toHaveLength(4);
  expect(parameter.choices.every((parts: { roof: { shape: string } }[]) => parts.length === 1 && parts.every(part => Boolean(part.roof)))).toBe(true);
  expect(parameter.choices.map((parts: { footprint: { exterior: number[][] }; roof: { shape: string } }[]) => `${parts[0].footprint.exterior.length}/${parts[0].roof.shape}`).sort()).toEqual(['4/flat', '4/gable', '6/flat', '6/gable']);
  expect(workflow.parameters.filter((input: { binding: string }) => input.binding !== 'geometry.parts')).toEqual(original.workflow.parameters);
  for (const key of ['subjects', 'sampling', 'baseline', 'scenarios', 'model_inputs', 'weather', 'engines', 'engine_settings', 'outputs']) expect(workflow[key], key).toEqual(original.workflow[key]);
  expect(study.protocol.expected_evaluations).toBeUndefined();
  await page.goto(originalUrl);
  const retained = await exportedOwnerCheck(page, info, 'original-training');
  expect(retained.workflow.subjects).toEqual(original.workflow.subjects);
  expect(retained.workflow.parameters).toEqual(original.workflow.parameters);
  expect(retained.study.protocol).toEqual(original.protocol);
});

test('geometry compatibility excludes an invalid courtyard only after explicit student acceptance', async ({ page }, info) => {
  await start(page);
  await page.getByRole('button', { name: 'Footprint & roof variants', exact: true }).click();
  const editor = panel(page);
  await editor.getByRole('checkbox', { name: 'Courtyard', exact: true }).check();
  await editor.getByText('Courtyard dimensions', { exact: true }).click();
  await editor.getByRole('spinbutton', { name: 'Courtyard Courtyard length (m)', exact: true }).fill('40');
  await editor.getByRole('button', { name: 'Check combinations', exact: true }).click();
  const acceptance = editor.getByRole('checkbox', { name: /Use only the compatible combinations shown/ });
  await expect(acceptance).toBeVisible();
  await expect(editor).toContainText('courtyard must fit strictly inside');
  await expect(editor.getByRole('button', { name: 'Apply compatible variants', exact: true })).toBeDisabled();
  await acceptance.check();
  await editor.getByRole('button', { name: 'Apply compatible variants', exact: true }).click();
  await expect(page.locator('.nb-save')).toContainText('Saved in this browser');
  const { workflow } = await exportedOwnerCheck(page, info);
  const parameter = workflow.parameters.find((input: { binding: string }) => input.binding === 'geometry.parts');
  expect(parameter.choices).toHaveLength(1);
  expect(parameter.choices[0][0].footprint.holes).toEqual([]);
  expect(parameter.choices[0][0].footprint.exterior).toHaveLength(4);
});

test('geometry variant buffers recover blanks and scientific edits invalidate checked correspondence', async ({ page }, info) => {
  await start(page);
  await page.getByRole('button', { name: 'Footprint & roof variants', exact: true }).click();
  let editor = panel(page);
  await editor.getByRole('checkbox', { name: 'L-shape', exact: true }).check();
  await editor.getByRole('checkbox', { name: 'Gable', exact: true }).check();
  await editor.getByRole('spinbutton', { name: 'Length (m)', exact: true }).fill('');
  await expect(page.locator('.nb-save')).toContainText('Saved in this browser');
  await page.reload();
  await page.getByRole('button', { name: 'Footprint & roof variants', exact: true }).click();
  editor = panel(page);
  await expect(editor.getByRole('checkbox', { name: 'L-shape', exact: true })).toBeChecked();
  await expect(editor.getByRole('checkbox', { name: 'Gable', exact: true })).toBeChecked();
  await expect(editor.getByRole('spinbutton', { name: 'Length (m)', exact: true })).toHaveValue('');
  await expect(editor.getByRole('button', { name: 'Check combinations', exact: true })).toBeDisabled();
  await editor.getByRole('spinbutton', { name: 'Length (m)', exact: true }).fill('24');
  await editor.getByRole('button', { name: 'Check combinations', exact: true }).click();
  await expect(editor.getByRole('button', { name: 'Apply compatible variants', exact: true })).toBeEnabled();
  await editor.getByRole('spinbutton', { name: 'Width (m)', exact: true }).fill('14');
  await expect(editor.getByRole('table')).toHaveCount(0);
  await expect(editor.getByRole('button', { name: 'Apply compatible variants', exact: true })).toBeDisabled();
  await expect(page.locator('.nb-save')).toContainText('Saved in this browser');
  const { workflow } = await exportedOwnerCheck(page, info);
  expect(workflow.parameters.some((input: { binding: string }) => input.binding === 'geometry.parts')).toBe(false);
});

test('the original training geometry cannot be edited into variants', async ({ page }, info) => {
  await start(page, true);
  await expect(page.getByRole('button', { name: 'Footprint & roof variants', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Customize a copy', exact: true })).toBeVisible();
  const { workflow, study } = await exportedOwnerCheck(page, info);
  const original = JSON.parse(await readFile(path.resolve('public/study-authoring/notebook/studies/training-pilot.study.json'), 'utf8'));
  expect(workflow.subjects).toEqual(original.workflow.subjects);
  expect(workflow.parameters).toEqual(original.workflow.parameters);
  expect(study.protocol).toEqual(original.protocol);
});
