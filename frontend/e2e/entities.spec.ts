// SPDX-License-Identifier: MIT
import { expect, test, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';

test.beforeEach(async ({ page }) => {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Login with Chalmers CID', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Welcome back, Alex.', exact: true })).toBeVisible();
});
async function screenshots(page: Page, label: string) {
  await mkdir('test-results/screenshots', { recursive: true });
  for (const [name, width, height] of [['desktop', 1440, 1000], ['tablet', 834, 1112], ['mobile', 390, 844]] as const) {
    await page.setViewportSize({ width, height });
    await page.screenshot({ path: `test-results/screenshots/${label}-${name}.png`, animations: 'disabled' });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
}

test('catalogue authoring previews and privately edits, duplicates and deletes every entity kind', async ({ page }) => {
  test.setTimeout(90000);
  const cases = [
    ['material', 'Materials', 'Mineral wool'], ['glazing', 'Glazing', 'Clear glazing · reference library material'],
    ['window', 'Windows', 'MF SE.02 · whole window'], ['layer', 'Layers', 'Mineral wool · 80 mm'],
    ['component', 'Components', 'External wall · skin'], ['element', 'Elements', 'MF SE.02 · external wall'],
    ['construction-set', 'Construction Sets', 'MF SE.02 · reference construction set'], ['archetype', 'Archetypes', 'MF SE.02 · existing'],
  ];
  for (const [kind, label, source] of cases) {
    await page.goto(`/materials?tab=${kind}&library=workspace`);
    const catalogue = page.getByRole('list', { name: `${label} catalogue`, exact: true });
    await catalogue.getByRole('button', { name: `Preview ${source}`, exact: true }).click();
    let modal = page.getByRole('dialog', { name: `Preview ${source}`, exact: true });
    await expect(modal).toBeVisible();
    if (kind === 'window') {
      await expect(modal.getByRole('heading', { name: 'Whole-window performance' })).toBeVisible();
      await expect(modal.getByText('Carbon is unavailable.', { exact: false })).toBeVisible();
      await screenshots(page, 'window-preview');
      await page.keyboard.press('Escape');
      await expect(modal).toHaveCount(0);
      await expect(catalogue.getByRole('button', { name: `Preview ${source}`, exact: true })).toBeFocused();
      await catalogue.getByRole('button', { name: `Preview ${source}`, exact: true }).click();
      modal = page.getByRole('dialog', { name: `Preview ${source}`, exact: true });
    }
    await modal.getByRole('button', { name: `Duplicate ${source}`, exact: true }).click();
    modal = page.getByRole('dialog', { name: `Edit ${source} · copy`, exact: true });
    await expect(modal).toBeVisible();
    const name = `Private ${kind} review`;
    await modal.getByRole('textbox', { name: 'Name · required', exact: true }).fill(name);
    if (kind === 'window') await modal.getByRole('spinbutton', { name: 'Whole-window Uw · W/(m² K)', exact: true }).fill('1.1');
    if (kind === 'construction-set') await screenshots(page, 'construction-set-editor');
    await modal.getByRole('button', { name: 'Save definition', exact: true }).click();
    modal = page.getByRole('dialog', { name: `Preview ${name}`, exact: true });
    await expect(modal).toBeVisible();
    await modal.getByRole('button', { name: 'Close dialog', exact: true }).click();
    await page.reload();
    await expect(catalogue.getByRole('button', { name, exact: true })).toBeVisible();
    await catalogue.getByRole('button', { name: `Edit ${name}`, exact: true }).click();
    modal = page.getByRole('dialog', { name: `Edit ${name}`, exact: true });
    await modal.getByRole('textbox', { name: 'Description & assumptions', exact: true }).fill('A private authored definition.');
    await modal.getByRole('button', { name: 'Save definition', exact: true }).click();
    modal = page.getByRole('dialog', { name: `Preview ${name}`, exact: true });
    await expect(modal.getByText('A private authored definition.', { exact: true })).toBeVisible();
    await modal.getByRole('button', { name: `Delete ${name}`, exact: true }).click();
    modal = page.getByRole('dialog', { name: `Delete ${name}`, exact: true });
    await modal.getByRole('button', { name: 'Delete definition', exact: true }).click();
    await expect(modal).toHaveCount(0);
    await expect(catalogue.getByRole('button', { name, exact: true })).toHaveCount(0);
    await expect(catalogue.getByRole('button', { name: source, exact: true })).toBeVisible();
  }
  await page.goto('/materials?tab=material&library=workspace');
  await page.getByRole('list', { name: 'Materials catalogue', exact: true }).getByRole('button', { name: 'Delete Mineral wool', exact: true }).click();
  const blocked = page.getByRole('dialog', { name: 'Delete Mineral wool', exact: true });
  await expect(blocked.getByText('This definition is still used by', { exact: false })).toBeVisible();
  await expect(blocked.getByRole('button', { name: 'Delete definition', exact: true })).toBeDisabled();
});

test('catalogue authoring retains invalid composition edits and isolates saved definitions by account', async ({ page }) => {
  await page.goto('/materials?tab=layer&library=workspace');
  await page.getByRole('list', { name: 'Layers catalogue', exact: true }).getByRole('button', { name: 'Duplicate Timber + mineral wool · 140 mm', exact: true }).click();
  let modal = page.getByRole('dialog', { name: 'Edit Timber + mineral wool · 140 mm · copy', exact: true });
  await modal.getByRole('textbox', { name: 'Name · required', exact: true }).fill('Alex private composite');
  await modal.getByRole('spinbutton', { name: 'Area fraction · 0–1', exact: true }).first().fill('.5');
  await modal.getByRole('button', { name: 'Save definition', exact: true }).click();
  await expect(modal.getByRole('alert')).toBeVisible();
  await expect(modal.getByRole('textbox', { name: 'Name · required', exact: true })).toHaveValue('Alex private composite');
  await modal.getByRole('spinbutton', { name: 'Area fraction · 0–1', exact: true }).first().fill('.15');
  await modal.getByRole('button', { name: 'Save definition', exact: true }).click();
  modal = page.getByRole('dialog', { name: 'Preview Alex private composite', exact: true });
  await expect(modal).toBeVisible();
  await modal.getByRole('button', { name: 'Close dialog', exact: true }).click();
  const privateUrl = page.url();
  await page.getByRole('button', { name: 'User menu', exact: true }).click();
  await page.getByRole('button', { name: 'Preferences', exact: true }).click();
  await page.getByLabel('Switch demo account').selectOption({ label: 'Sam Berg' });
  await expect(page.getByRole('heading', { name: 'Welcome back, Sam.', exact: true })).toBeVisible();
  await page.goto(privateUrl);
  await expect(page.getByRole('button', { name: 'Alex private composite', exact: true })).toHaveCount(0);
  await expect(page.getByRole('complementary', { name: 'Selected catalogue record' })).toHaveCount(0);
  await page.getByRole('button', { name: 'User menu', exact: true }).click();
  await page.getByRole('button', { name: 'Preferences', exact: true }).click();
  await page.getByLabel('Switch demo account').selectOption({ label: 'Alex Lind' });
  await expect(page.getByRole('heading', { name: 'Welcome back, Alex.', exact: true })).toBeVisible();
  await page.goto(privateUrl);
  await expect(page.getByRole('button', { name: 'Alex private composite', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Windows', exact: true }).click();
  await page.getByRole('button', { name: 'New window', exact: true }).click();
  modal = page.getByRole('dialog', { name: 'New window', exact: true });
  await modal.getByRole('textbox', { name: 'Name · required', exact: true }).fill('Authored whole window');
  await modal.getByRole('button', { name: 'Save definition', exact: true }).click();
  modal = page.getByRole('dialog', { name: 'Preview Authored whole window', exact: true });
  await expect(modal.getByRole('heading', { name: 'Whole-window performance' })).toBeVisible();
  await expect(modal.getByText('Carbon is unavailable.', { exact: false })).toBeVisible();
});

