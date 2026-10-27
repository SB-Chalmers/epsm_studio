// SPDX-License-Identifier: MIT
import { expect, test } from '@playwright/test';
import { installHistoricalRecords } from './legacyHistory';

test.beforeEach(async ({ page }) => {
  await page.route('https://**/*', route => route.abort());
  await page.goto('/login');
  await page.getByRole('button', { name: 'Login with Chalmers CID', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Welcome back, Alex.', exact: true })).toBeVisible();
});

test('a named project can start with a question, add buildings later and return to the same study', async ({ page }) => {
  await page.getByRole('link', { name: 'Create a project', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Add buildings later', exact: false })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('region', { name: /Map/ })).toHaveCount(0);
  await page.getByLabel('Project name · required', { exact: true }).fill('My first study workspace');
  await page.getByRole('button', { name: 'Create project & choose a study', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'What would you like to investigate?', exact: true })).toBeVisible();
  const projectId = page.url().match(/\/projects\/([^/]+)\//)![1];
  await page.getByRole('button', { name: 'Start Assess performance', exact: true }).click();
  await expect(page).toHaveURL(/\/studies\/study-[^/]+\/setup$/);
  const studyUrl = page.url();
  await page.getByLabel('Study name', { exact: true }).fill('A question before geometry');
  await page.getByRole('button', { name: 'Save draft', exact: true }).first().click();
  await expect(page.getByText('Study draft saved.', { exact: false })).toBeVisible();
  await page.getByRole('link', { name: 'Review project buildings', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'No project buildings yet', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Return to study', exact: true }).click();
  await expect(page).toHaveURL(studyUrl);
  await page.getByRole('link', { name: 'Review project buildings', exact: true }).click();
  await page.getByRole('link', { name: 'Add project buildings', exact: true }).click();
  await page.getByRole('button', { name: /Author a custom building/ }).click();
  await page.getByRole('button', { name: 'Save buildings to project', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Buildings & evidence', exact: true })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/projects/${projectId}/buildings\\?study=`));
  await page.getByRole('complementary', { name: 'Selected building inspector' }).getByLabel(/^Construction year/).fill('1988');
  await page.getByRole('button', { name: 'Save and return to study', exact: true }).first().click();
  await expect(page).toHaveURL(studyUrl);
  await expect(page.getByLabel('Study name', { exact: true })).toHaveValue('A question before geometry');
  await page.getByRole('link', { name: 'Review project buildings', exact: true }).click();
  await expect(page.getByRole('complementary', { name: 'Selected building inspector' }).getByLabel(/^Construction year/)).toHaveValue('1988');
});

test('workspace information replaces simulated resources and inert scientific defaults', async ({ page }) => {
  await expect(page.getByRole('link', { name: 'System status', exact: true })).toHaveCount(0);
  await page.goto('/status');
  await expect(page).toHaveURL(/\/settings#workspace-information$/);
  await expect(page.getByRole('heading', { name: 'Saved work and execution', exact: true })).toBeVisible();
  await page.goto('/home?tab=status');
  await expect(page).toHaveURL(/\/settings#workspace-information$/);
  await expect(page.getByText('CPU utilisation', { exact: true })).toHaveCount(0);
  await expect(page.getByText('New evaluation defaults', { exact: true })).toHaveCount(0);
  await expect(page.getByLabel(/^Energy engine/)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Reset my demo workspace', exact: true })).toHaveCount(0);
  await page.getByRole('checkbox', { name: /Reduce motion/ }).check();
  await expect(page.getByText('Preferences saved in this browser.', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('checkbox', { name: /Reduce motion/ })).toBeChecked();
});

test('old records remain recoverable and invalid historical links never show another record', async ({ page }) => {
  await installHistoricalRecords(page);
  await page.goto('/projects/demo-alex-landala/studies');
  await expect(page.getByText('Earlier prototype studies', { exact: true })).toHaveCount(0);
  await page.goto('/settings');
  await page.getByText('Earlier prototype records', { exact: true }).click();
  await page.getByRole('link', { name: 'Landala renovation portfolio · 2 records', exact: true }).click();
  await expect(page.getByText('Original record · completed · revision 1.', { exact: false })).toBeVisible();
  await page.goto('/projects/demo-alex-landala/legacy-studies?study=missing-record');
  await expect(page.getByRole('heading', { name: 'Historical record unavailable', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Download illustrative JSON', exact: true })).toHaveCount(0);
  await page.goto('/projects/demo-alex-landala/studies?study=legacy-study');
  await expect(page.getByText('Original record · queued · revision 1.', { exact: false })).toBeVisible();
  await expect(page.getByText('Statuses describe the original saved record; no jobs are running.', { exact: false })).toBeVisible();
  await page.reload();
  await expect(page.getByText('Original record · queued · revision 1.', { exact: false })).toBeVisible();
});
