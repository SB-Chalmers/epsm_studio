// SPDX-License-Identifier: MIT
import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test.use({ viewport: { width: 1440, height: 1000 } });

async function trainingNotebook(page: Page, projectName: string) {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Login with Chalmers CID' }).click();
  await expect(page.getByRole('heading', { name: 'Welcome back, Alex.' })).toBeVisible();
  await page.goto('/projects/new');
  await expect(page.getByRole('heading', { name: 'A home for your studies' })).toBeVisible();
  await page.getByLabel('Project name', { exact: true }).fill(projectName);
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('heading', { name: 'What would you like to learn?' })).toBeVisible();
  await page.locator('.nb-entry-grid').getByRole('button', { name: /Explore/ }).click();
  await page.locator('.nb-preset-grid').getByRole('button', { name: /^Training data/ }).click();
  await expect(page.getByRole('navigation', { name: 'Study chapters' })).toBeVisible();
  await expect(page.locator('.nb-save')).toContainText('Saved in this browser');
  return page.url().replace(/\/question(?:\?.*)?$/, '');
}

test('authored results stay empty while explicitly selected sources retain their own evidence', async ({ page }, info) => {
  const errors: string[] = [], sourceRequests: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => { if (request.url().includes('/study-platform/examples/renovation-paired/')) sourceRequests.push(request.url()); });
  const base = await trainingNotebook(page, 'Notebook source separation');
  const studyId = base.split('/').at(-1)!;
  await page.goto(`${base}/results`);
  await expect(page.getByText('No executed results for this study yet.')).toBeVisible();
  expect(sourceRequests).toEqual([]);

  await page.getByRole('button', { name: 'Demonstration data', exact: true }).click();
  await expect(page.locator('p.notebook-source-warning')).toHaveText('Demonstration data — not calculated from this setup.');
  const table = page.getByRole('table');
  await expect(table.getByRole('row')).toHaveCount(11);
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(table.getByRole('row')).toHaveCount(3);
  await page.getByRole('combobox', { name: 'Execution', exact: true }).selectOption('failed');
  await expect(table.getByRole('row')).toHaveCount(2);
  await expect(table.getByText('Unknown', { exact: true })).toBeVisible();
  const demoDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export selected table CSV', exact: true }).click();
  const demoFile = await demoDownload;
  await demoFile.saveAs(info.outputPath('independent-demonstration.csv'));
  const demoText = await readFile(info.outputPath('independent-demonstration.csv'), 'utf8');
  expect(demoText).toContain('demonstration_not_calculated');
  expect(demoText).toContain('demonstration-own-study');
  expect(demoText).not.toContain(studyId);
  expect(sourceRequests).toEqual([]);

  await page.getByRole('button', { name: 'Verified example · 6 evaluations', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Windows and wall insulation · paired engines' })).toBeVisible();
  await expect(table.getByRole('row')).toHaveCount(7);
  expect(sourceRequests.filter(url => url.endsWith('/index.json'))).toHaveLength(1);
  expect(sourceRequests.filter(url => url.includes('/cases/'))).toHaveLength(0);
  expect(sourceRequests.filter(url => url.includes('/downloads/'))).toHaveLength(0);
  await expect(page.getByRole('link', { name: /Complete portable archive ZIP/ })).toHaveAttribute('href', '/study-platform/examples/renovation-paired/downloads/archive.zip');
  await expect(page.getByRole('link', { name: /^Inputs and outputs dataset/ })).toHaveAttribute('href', '/study-authoring/results/f040579cdc04749c63e4c25a61ba641e85059aee7eed966858f40a54d70937e6/dataset.zip');
  const retainedDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export selected table CSV', exact: true }).click();
  const retainedFile = await retainedDownload;
  await retainedFile.saveAs(info.outputPath('verified-source.csv'));
  const retainedText = await readFile(info.outputPath('verified-source.csv'), 'utf8');
  expect(retainedText).toContain('f040579cdc04749c63e4c25a61ba641e85059aee7eed966858f40a54d70937e6');
  expect(retainedText).not.toContain(studyId);
  await page.screenshot({ path: info.outputPath('notebook-results-desktop.png'), fullPage: true, animations: 'disabled' });

  await page.getByRole('button', { name: 'Inspect baseline, RC', exact: true }).click();
  await expect(page.getByText('Signals and native downloads', { exact: true })).toBeVisible();
  expect(sourceRequests.filter(url => url.includes('/cases/'))).toHaveLength(1);
  expect(sourceRequests.filter(url => url.includes('/downloads/'))).toHaveLength(0);
  await page.getByRole('button', { name: 'Close case', exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: info.outputPath('notebook-results-mobile.png'), fullPage: true, animations: 'disabled' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'This study', exact: true }).click();
  await expect(page.getByText('No executed results for this study yet.')).toBeVisible();
  expect(errors).toEqual([]);
});

test('current review gates mock delivery and portable kits contain no results or executable launcher', async ({ page }, info) => {
  const errors: string[] = [], submittedRequests: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => { if (request.method() === 'POST') submittedRequests.push(request.url()); });
  const base = await trainingNotebook(page, 'Notebook delivery review');
  await page.goto(`${base}/execution`);
  await expect(page.getByRole('heading', { name: 'Review this revision first.' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Preview server submission', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Return to Review', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Accept authoring review', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Accept authoring review', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Preview server submission', exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath('notebook-delivery-desktop.png'), fullPage: true, animations: 'disabled' });
  await page.getByRole('button', { name: 'Preview server submission', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Playback complete', exact: true })).toBeVisible();
  await expect(page.getByText('The interface demonstration has finished. No scientific results were generated.')).toBeVisible();
  const kitDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download Vera prototype kit', exact: true }).click();
  const kit = await kitDownload;
  await kit.saveAs(info.outputPath('vera-prototype.zip'));
  const contents = await readFile(info.outputPath('vera-prototype.zip'));
  const entries: Record<string, string> = {};
  let offset = 0;
  while (contents.readUInt32LE(offset) === 0x04034b50) {
    const length = contents.readUInt32LE(offset + 18), nameLength = contents.readUInt16LE(offset + 26);
    const name = contents.subarray(offset + 30, offset + 30 + nameLength).toString('utf8');
    entries[name] = contents.subarray(offset + 30 + nameLength, offset + 30 + nameLength + length).toString('utf8');
    offset += 30 + nameLength + length;
  }
  expect(JSON.parse(entries['study.json']).format).toBe('epsm-study-spec/1');
  expect(JSON.parse(entries['study.json']).workflow).toEqual(JSON.parse(entries['workflow.json']));
  expect(entries['example-launcher.py']).toContain('raise SystemExit');
  expect(entries['README.txt']).toContain('not a prepared execution plan');
  for (const absent of ['results.json', 'results.duckdb', 'archive.zip']) expect(Object.keys(entries)).not.toContain(absent);
  await page.goto(`${base}/results`);
  await expect(page.getByText('No executed results for this study yet.')).toBeVisible();
  await page.goto(`${base}/question`);
  const previousRevision = Number((await page.locator('.nb-save small').innerText()).match(/Revision (\d+)/)![1]);
  await page.getByLabel('Study name', { exact: true }).fill('Edited after the review');
  await page.getByLabel('Study name', { exact: true }).press('Tab');
  await expect.poll(async () => Number((await page.locator('.nb-save small').innerText()).match(/Revision (\d+)/)![1])).toBeGreaterThan(previousRevision);
  await page.goto(`${base}/execution`);
  await expect(page.getByRole('heading', { name: 'Review this revision first.' })).toBeVisible();
  await expect(page.getByText('Earlier delivery choice · setup has changed')).toBeVisible();
  expect(submittedRequests).toEqual([]);
  expect(errors).toEqual([]);
});
