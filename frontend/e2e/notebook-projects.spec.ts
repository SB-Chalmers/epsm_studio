// SPDX-License-Identifier: MIT
import { expect, test, type Page } from '@playwright/test';

async function catalogueSnapshot(page: Page, addMarker = false) {
  return page.evaluate(async mark => {
    const request = indexedDB.open('epsm-studio-demo-v1');
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error);
    });
    try {
      const transaction = database.transaction('workspace', mark ? 'readwrite' : 'readonly');
      const store = transaction.objectStore('workspace');
      const read = store.get('state');
      const state = await new Promise<Record<string, unknown>>((resolve, reject) => {
        read.onsuccess = () => resolve(read.result); read.onerror = () => reject(read.error);
      });
      if (mark) {
        const tombstones = (state.catalogueTombstones ??= {}) as Record<string, string[]>;
        const account = state.sessionId as string;
        tombstones[account] = [...(tombstones[account] ?? []), 'notebook-project-test-retained-catalogue-marker'];
        const written = store.put(state, 'state');
        await new Promise<void>((resolve, reject) => { written.onsuccess = () => resolve(); written.onerror = () => reject(written.error); });
      }
      return JSON.stringify({ items: state.catalogueItems, tombstones: state.catalogueTombstones });
    } finally { database.close(); }
  }, addMarker);
}

test('projects manage fresh notebook studies while retaining catalogue storage', async ({ page }) => {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Login with Chalmers CID' }).click();
  await expect(page).toHaveURL(/\/home$/);
  const catalogue = await catalogueSnapshot(page, true);
  await page.goto('/projects/new');
  await page.getByRole('textbox', { name: 'Project name', exact: true }).fill('Notebook project smoke');
  await page.getByRole('textbox', { name: /Description/ }).fill('A temporary authoring project');
  await page.getByRole('button', { name: /^Create project/ }).click();
  await expect(page).toHaveURL(/\/studies\/new$/);
  const projectId = new URL(page.url()).pathname.split('/')[2];
  await page.getByRole('button', { name: /^Assess / }).click();
  await page.getByRole('button', { name: /^Fixed assessment / }).click();
  await expect(page).toHaveURL(/\/question$/);

  await page.goto('/projects');
  let card = page.getByRole('article', { name: 'Project Notebook project smoke', exact: true });
  await expect(card.getByText('1 notebook study', { exact: true })).toBeVisible();
  await card.getByRole('button', { name: 'Edit project Notebook project smoke' }).click();
  let dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox', { name: 'Project name', exact: true }).fill('Notebook project renamed');
  await dialog.getByRole('button', { name: 'Save project details' }).click();
  await expect(dialog).toHaveCount(0);
  card = page.getByRole('article', { name: 'Project Notebook project renamed', exact: true });
  await expect(card.getByText('1 notebook study', { exact: true })).toBeVisible();
  await card.getByRole('button', { name: 'Duplicate project inputs for Notebook project renamed' }).click();
  await expect(page).toHaveURL(/\/projects\/project-[^/]+$/);
  const copyId = new URL(page.url()).pathname.split('/')[2];
  expect(copyId).not.toBe(projectId);
  await expect(page.getByText('Start your first notebook', { exact: true })).toBeVisible();

  await page.goto('/projects');
  let copy = page.getByRole('article', { name: 'Project Notebook project renamed · copy', exact: true });
  await expect(copy.getByText('0 notebook studies', { exact: true })).toBeVisible();
  await copy.getByRole('button', { name: 'Delete project Notebook project renamed · copy', exact: true }).click();
  dialog = page.getByRole('dialog');
  await expect(dialog.getByText(/0 notebook studies and their recoverable drafts/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Delete project and notebooks' }).click();
  await expect(copy).toHaveCount(0);
  card = page.getByRole('article', { name: 'Project Notebook project renamed', exact: true });
  await expect(card.getByText('1 notebook study', { exact: true })).toBeVisible();
  await card.getByRole('button', { name: 'Delete project Notebook project renamed', exact: true }).click();
  dialog = page.getByRole('dialog');
  await expect(dialog.getByText(/1 notebook study and their recoverable drafts/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Delete project and notebooks' }).click();
  await expect(card).toHaveCount(0);
  expect(await catalogueSnapshot(page)).toBe(catalogue);
  expect(await page.locator('a[href*="/buildings"]').count()).toBe(0);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
