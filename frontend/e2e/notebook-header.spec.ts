// SPDX-License-Identifier: MIT
import { expect, test } from '@playwright/test';

test('the complete project name fits desktop headers and the native switcher retains keyboard navigation', async ({ page }) => {
  const name = 'Landala renovation portfolio — environmental performance across buildings and roof alternatives';
  await page.goto('/login');
  await page.getByRole('button', { name: 'Login with Chalmers CID', exact: true }).click();
  await expect(page).toHaveURL(/\/home$/);
  await page.goto('/projects/new');
  await page.getByRole('textbox', { name: 'Project name', exact: true }).fill(name);
  await page.getByRole('button', { name: /^Create project/ }).click();
  await expect(page).toHaveURL(/\/studies\/new$/);
  const projectId = new URL(page.url()).pathname.split('/')[2];
  await page.getByRole('button', { name: /^Assess / }).click();
  await page.getByRole('button', { name: /^Fixed assessment / }).click();
  for (const width of [1440, 1024]) {
    await page.setViewportSize({ width, height: 1024 });
    const label = page.locator('.project-switcher-label');
    await expect(label).toHaveText(name);
    await expect(label).toBeVisible();
    const geometry = await label.evaluate(element => {
      const box = element.getBoundingClientRect(), header = element.closest('.app-header')!.getBoundingClientRect();
      return { width: element.clientWidth, scrollWidth: element.scrollWidth, height: element.clientHeight, scrollHeight: element.scrollHeight, top: box.top, bottom: box.bottom, headerTop: header.top, headerBottom: header.bottom };
    });
    expect(geometry.scrollWidth).toBeLessThanOrEqual(geometry.width);
    expect(geometry.scrollHeight).toBeLessThanOrEqual(geometry.height);
    expect(geometry.top).toBeGreaterThanOrEqual(geometry.headerTop);
    expect(geometry.bottom).toBeLessThanOrEqual(geometry.headerBottom);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  const select = page.getByRole('combobox', { name: 'Switch project', exact: true });
  await expect(select).toHaveValue(projectId);
  const next = await select.evaluate(element => {
    const control = element as HTMLSelectElement;
    const index = control.selectedIndex < control.options.length - 1 ? control.selectedIndex + 1 : control.selectedIndex - 1;
    return { key: control.options[index].label[0].toLowerCase(), value: control.options[index].value };
  });
  expect(next.value).toBeTruthy();
  expect(next.value).not.toBe(projectId);
  await select.focus();
  await expect(select).toBeFocused();
  // Native type-ahead uses the actual keyboard and works in headless Chromium,
  // whose macOS popup does not process arrow/Enter selection even for plain HTML.
  await select.press(next.key);
  await expect(page).toHaveURL(new RegExp(`/projects/${next.value}$`));
});
