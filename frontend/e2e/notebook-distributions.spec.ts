// SPDX-License-Identifier: MIT
import { expect, test, type Page } from '@playwright/test';

async function start(page: Page, preset: RegExp) {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Login with Chalmers CID' }).click();
  await expect(page).toHaveURL(/\/home$/);
  await page.goto('/projects/demo-alex-landala/studies/new');
  await page.getByRole('button', { name: /^Explore / }).click();
  await page.getByRole('button', { name: preset }).click();
  await expect(page).toHaveURL(/\/question$/);
  await page.getByRole('navigation', { name: 'Study chapters' }).getByRole('link', { name: /Inputs & changes/ }).click();
}

test('distribution sketches track live form values and remain accessible on mobile', async ({ page }) => {
  await start(page, /^Occupancy uncertainty /);
  const row = page.locator('.nb-applied-item').filter({ has: page.getByRole('button', { name: /^Occupant density / }) });
  await row.getByRole('button', { name: /^Occupant density / }).click();
  const editor = row.getByRole('region', { name: 'Occupant density editor' });
  const preview = editor.getByRole('figure', { name: 'Occupant density distribution preview' });
  await expect(preview.getByRole('img')).toHaveAccessibleName('Occupant density: uniform distribution');
  await editor.getByRole('spinbutton', { name: /^Minimum/ }).fill('0.01');
  await editor.getByRole('spinbutton', { name: /^Maximum/ }).fill('0.05');
  await editor.getByRole('combobox', { name: 'Distribution', exact: true }).selectOption('log_uniform');
  await expect(preview.getByRole('img')).toHaveAccessibleName('Occupant density: log-uniform distribution');
  await expect(preview).toContainText('0.01–0.05 people/m²');
  await editor.getByRole('combobox', { name: 'Distribution', exact: true }).selectOption('normal');
  await editor.getByRole('spinbutton', { name: 'Mean', exact: true }).fill('0.03');
  await editor.getByRole('spinbutton', { name: 'Standard deviation' }).fill('0.006');
  await expect(preview.getByRole('img')).toHaveAccessibleDescription(/standard deviation 0.006 people\/m²/);
  await editor.getByText('Scope, bounds & applicability', { exact: true }).click();
  await editor.getByRole('combobox', { name: 'Bounds policy' }).selectOption('validate');
  await expect(preview).toContainText('Validate: bounds are checked by the owner');
  await expect(page.locator('.nb-save')).toContainText('Saved in this browser');
  await page.setViewportSize({ width: 1440, height: 1024 });
  await preview.evaluate(element => element.scrollIntoView({ block: 'center' }));
  await preview.screenshot({ path: '/private/tmp/distribution-normal-desktop.png', animations: 'disabled' });
  await page.setViewportSize({ width: 390, height: 844 });
  await preview.evaluate(element => element.scrollIntoView({ block: 'center' }));
  await preview.screenshot({ path: '/private/tmp/distribution-normal-mobile.png', animations: 'disabled' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await editor.getByRole('spinbutton', { name: /^Minimum/ }).fill('');
  await expect(preview.getByRole('status')).toContainText('Enter both finite bounds');
  await expect(preview.getByRole('img')).toHaveCount(0);
  await expect(page.locator('.nb-save')).toContainText('Saved in this browser');
  await page.reload();
  await page.getByRole('button', { name: /^Occupant density / }).click();
  await expect(page.getByRole('spinbutton', { name: /^Minimum/ })).toHaveValue('');
  await page.getByText('Scope, bounds & applicability', { exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'Bounds policy' })).toHaveValue('validate');
});

test('a lower applied row opens its editor inline and keyboard toggles preserve the draft', async ({ page }) => {
  await start(page, /^Training data /);
  const button = page.locator('.nb-applied-open').filter({ hasText: 'Heating setpoint' });
  await button.focus();
  await button.press('Enter');
  await expect(button).toHaveAttribute('aria-expanded', 'true');
  const row = button.locator('..').locator('..');
  const editor = row.getByRole('region', { name: 'Heating setpoint editor' });
  await expect(editor).toBeVisible();
  await expect(page.locator('.nb-input-editor')).toHaveCount(1);
  expect(await editor.evaluate(element => element.previousElementSibling?.classList.contains('nb-applied-row'))).toBe(true);
  await editor.getByRole('spinbutton', { name: /^Minimum/ }).fill('17');
  await expect(page.locator('.nb-save')).toContainText('Saved in this browser');
  await button.focus();
  await button.press('Space');
  await expect(editor).toHaveCount(0);
  await button.press('Enter');
  await expect(editor.getByRole('spinbutton', { name: /^Minimum/ })).toHaveValue('17');
  await expect(page.locator('.nb-input-editor')).toHaveCount(1);
});
