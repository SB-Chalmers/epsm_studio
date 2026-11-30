// SPDX-License-Identifier: MIT
import { expect, test, type Page } from '@playwright/test';
import path from 'node:path';

async function login(page: Page) {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Login with Chalmers CID', exact: true }).click();
  await expect(page).toHaveURL(/\/home$/);
}
async function createProject(page: Page, name: string) {
  await page.goto('/projects/new');
  await page.getByRole('textbox', { name: 'Project name', exact: true }).fill(name);
  await page.getByRole('button', { name: /^Create project/ }).click();
  await expect(page).toHaveURL(/\/projects\/project-[^/]+\/studies\/new$/);
  return new URL(page.url()).pathname.split('/')[2];
}
async function notebookCount(page: Page): Promise<number> {
  return page.evaluate(async () => {
    if (!(await indexedDB.databases()).some(database => database.name === 'epsm-studio-notebook-v1')) return 0;
    const request = indexedDB.open('epsm-studio-notebook-v1');
    const database = await new Promise<IDBDatabase>((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    try {
      const read = database.transaction('accounts').objectStore('accounts').getAll();
      const values = await new Promise<{ studies: unknown[] }[]>((resolve, reject) => { read.onsuccess = () => resolve(read.result); read.onerror = () => reject(read.error); });
      return values.reduce((sum, value) => sum + value.studies.length, 0);
    } finally { database.close(); }
  });
}

for (const entry of ['Assess', 'Compare', 'Explore']) {
  test(`Home ${entry} asks for an explicit project and preserves the starting point`, async ({ page }) => {
    await login(page);
    const otherName = 'A separate portfolio for courtyard geometry and material uncertainty';
    const otherId = await createProject(page, otherName);
    await page.goto('/home');
    await page.locator('.nb-home-journey').getByRole('link', { name: new RegExp(`^${entry} `) }).click();
    await expect(page).toHaveURL(`/studies/new?entry=${entry.toLowerCase()}`);
    await expect(page.getByRole('heading', { name: 'Choose a project', exact: true })).toBeVisible();
    await expect(page.getByRole('radio')).toHaveCount(2);
    await expect(page.locator('input[name="study-project"]:checked')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Continue with selected project', exact: true })).toBeDisabled();
    expect(await notebookCount(page)).toBe(0);
    if (entry === 'Assess') {
      await page.setViewportSize({ width: 1440, height: 1024 });
      await page.screenshot({ path: path.resolve('../docs/design/notebook-prototype/study-project-chooser-desktop.png'), animations: 'disabled' });
      await page.setViewportSize({ width: 390, height: 844 });
      await expect(page.getByRole('radio', { name: otherName, exact: true })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
      await page.screenshot({ path: path.resolve('../docs/design/notebook-prototype/study-project-chooser-mobile.png'), animations: 'disabled', fullPage: true });
    }
    // Select the older project explicitly instead of accepting the most recent one.
    await page.getByRole('radio', { name: 'Landala renovation portfolio', exact: true }).check();
    await page.getByRole('button', { name: 'Continue with selected project', exact: true }).click();
    await expect(page).toHaveURL(`/projects/demo-alex-landala/studies/new?entry=${entry.toLowerCase()}`);
    expect(page.url()).not.toContain(otherId);
    await expect(page.locator('.nb-entry-grid').getByRole('button', { name: new RegExp(`^${entry} `) })).toHaveAttribute('aria-pressed', 'true');
    expect(await notebookCount(page)).toBe(0);
    if (entry === 'Assess') {
      await page.getByRole('button', { name: /^Fixed assessment / }).click();
      await expect(page).toHaveURL(/\/projects\/demo-alex-landala\/studies\/notebook-[^/]+\/question$/);
      expect(await notebookCount(page)).toBe(1);
    }
  });
}

test('a student with no projects creates one explicitly and retains Explore without creating a study early', async ({ page }) => {
  await login(page);
  await page.goto('/projects');
  await page.getByRole('button', { name: 'Delete project Landala renovation portfolio', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete project and notebooks', exact: true }).click();
  await expect(page.getByRole('article', { name: 'Project Landala renovation portfolio', exact: true })).toHaveCount(0);
  await page.goto('/home');
  await page.locator('.nb-home-journey').getByRole('link', { name: /^Explore / }).click();
  await expect(page).toHaveURL('/projects/new?entry=explore');
  await expect(page.locator('.nb-new-project-context')).toContainText('Explore');
  await expect(page.getByRole('textbox', { name: 'Project name', exact: true })).toHaveValue('');
  expect(await notebookCount(page)).toBe(0);
  await page.getByRole('textbox', { name: 'Project name', exact: true }).fill('First explicit research project');
  await page.getByRole('button', { name: /^Create project/ }).click();
  await expect(page).toHaveURL(/\/projects\/project-[^/]+\/studies\/new\?entry=explore$/);
  await expect(page.getByRole('button', { name: /^Explore / })).toHaveAttribute('aria-pressed', 'true');
  expect(await notebookCount(page)).toBe(0);
  await page.getByRole('button', { name: /^Your own input effects / }).click();
  await expect(page).toHaveURL(/\/question$/);
  expect(await notebookCount(page)).toBe(1);
});

test('the empty Home action chooses context and existing project-scoped starts retain their project', async ({ page }) => {
  await login(page);
  await page.getByRole('link', { name: 'Start a study', exact: true }).click();
  await expect(page).toHaveURL('/studies/new');
  await expect(page.getByRole('radio', { name: 'Landala renovation portfolio', exact: true })).not.toBeChecked();
  await page.goto('/projects/demo-alex-landala/studies/new?entry=compare');
  await expect(page.locator('.nb-entry-grid').getByRole('button', { name: /^Compare / })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: /^Compare constructions / }).click();
  await expect(page).toHaveURL(/\/projects\/demo-alex-landala\/studies\/notebook-[^/]+\/question$/);
});

test('global project choices remain isolated when changing demo accounts', async ({ page }) => {
  await login(page);
  const privateName = 'Alex private input effects question';
  await createProject(page, privateName);
  await page.goto('/studies/new?entry=explore');
  await page.getByRole('radio', { name: privateName, exact: true }).check();
  await page.getByRole('button', { name: 'User menu', exact: true }).click();
  await page.getByRole('button', { name: 'Preferences', exact: true }).click();
  await page.getByRole('combobox', { name: 'Switch demo account', exact: true }).selectOption({ label: 'Sam Berg' });
  await expect(page).toHaveURL('/home');
  await page.locator('.nb-home-journey').getByRole('link', { name: /^Explore / }).click();
  await expect(page).toHaveURL('/studies/new?entry=explore');
  await expect(page.getByRole('radio', { name: privateName, exact: true })).toHaveCount(0);
  await expect(page.locator('input[name="study-project"]:checked')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Continue with selected project', exact: true })).toBeDisabled();
});

test('the global study starting point requires login', async ({ page }) => {
  await page.goto('/studies/new?entry=compare');
  await expect(page).toHaveURL('/login');
  await expect(page.getByRole('heading', { name: 'Choose a project', exact: true })).toHaveCount(0);
});
