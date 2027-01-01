// SPDX-License-Identifier: MIT
/**
 * Automated accessibility check (axe-core, WCAG 2.1 A and AA plus best
 * practice) on each page of the student journey, at desktop and phone width.
 * axe finds roughly a third of accessibility problems; keyboard use and screen
 * readers still need a person. See docs/accessibility.md.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

test.use({ launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } });

test.beforeEach(async ({ page }) => {
  await page.route('https://**/*', route => route.abort());
  await page.route('https://tiles.openfreemap.org/**', route => route.fulfill({
    contentType: 'application/json',
    body: JSON.stringify({ version: 8, sources: {}, layers: [{ id: 'test-paper', type: 'background', paint: { 'background-color': '#f1f2ee' } }] }),
  }));
});

async function check(page: Page, name: string) {
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 900 });
    const result = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'])
      // The map and 3D preview canvases are labelled by their section; axe can't read WebGL.
      .exclude('.maplibregl-canvas')
      .analyze();
    const problems = result.violations.map(v => `${v.id} (${v.impact}): ${v.help} at ${v.nodes.map(n => n.target.join(' ')).slice(0, 3).join(', ')}`);
    expect(problems, `${name} at ${width} px`).toEqual([]);
  }
  await page.setViewportSize({ width: 1280, height: 900 });
}

test('the student journey has no automatically detectable accessibility problems', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/login');
  await check(page, 'Sign-in');
  await page.getByRole('button', { name: 'Login with Chalmers CID' }).click();
  await expect(page.getByRole('heading', { name: 'Welcome back, Alex.' })).toBeVisible();
  await check(page, 'Home');

  await page.goto('/projects/new');
  await page.getByRole('button', { name: /Draw your own building/ }).click();
  await page.getByRole('button', { name: 'Hypothetical site', exact: true }).click();
  await check(page, 'New project');
  await page.getByLabel('Project name · required').fill('Accessibility check');
  await page.getByRole('button', { name: 'Create project and check buildings' }).click();
  await expect(page.getByRole('heading', { name: 'Buildings', exact: true })).toBeVisible();
  await check(page, 'Buildings');

  await page.goto('/materials?tab=construction');
  await page.getByLabel('Category').selectOption('External wall');
  await check(page, 'Material Database');
  await page.locator('.catalogue-card-button').first().click();
  await check(page, 'Construction details');
  await page.goto('/materials?tab=material&selected=' + encodeURIComponent('material:083e77ac66bad9d0'));
  await expect(page.getByRole('heading', { name: 'Climate data' })).toBeVisible();
  await check(page, 'Material with its climate record');
  await page.goto('/materials?tab=building-type&selected=mf_se02:existing');
  await expect(page.getByRole('heading', { name: 'Constructions and U-values' })).toBeVisible();
  await check(page, 'Building type details');
  await page.goto('/materials?tab=package&selected=deep');
  await expect(page.getByRole('heading', { name: 'Steps' })).toBeVisible();
  await check(page, 'Renovation package details');
  await page.goto('/materials?tab=reference');
  await expect(page.getByRole('button', { name: 'Renovation cost model' })).toBeVisible();
  await check(page, 'Reference data');
  for (const id of ['renovation/cost_model', 'lifecycle/service_lives', 'profiles/energy_class_bfs_2026_10', 'profiles/sveby_residential_v2']) {
    await page.goto('/materials?tab=reference&selected=' + encodeURIComponent(`reference:${id}`));
    await expect(page.getByRole('button', { name: 'All reference data' })).toBeVisible();
    await check(page, `Reference dataset ${id}`);
  }

  await page.goto('/home');
  await page.getByRole('link', { name: /Compare/ }).click();
  await check(page, 'Study set-up');
  await page.getByRole('button', { name: /Compare versions of a building/ }).click();
  await page.getByLabel('Study name').fill('Accessibility check');
  await page.getByLabel('Study name').blur();
  await check(page, 'Your question');
  await page.getByRole('button', { name: 'Continue to buildings' }).click();
  await page.getByRole('checkbox').first().check();
  await check(page, 'Study buildings');
  await page.getByRole('button', { name: 'Continue to versions' }).click();
  await page.getByRole('checkbox', { name: /Air leakage/ }).check();
  await check(page, 'Versions');
  await page.getByRole('button', { name: 'Continue to weather' }).click();
  await check(page, 'Weather');
  await page.getByRole('button', { name: 'Continue to simulation engines' }).click();
  await check(page, 'Simulation engines');
  await page.getByRole('button', { name: 'Continue to outputs' }).click();
  await check(page, 'Outputs');
  await page.getByRole('button', { name: 'Continue to download' }).click();
  await check(page, 'Download');

  await page.goto('/home');
  await page.getByRole('link', { name: /Compare/ }).click();
  await page.getByRole('button', { name: /Compare renovation packages/ }).click();
  await page.getByRole('button', { name: 'Continue to buildings' }).click();
  await page.getByRole('checkbox').first().check();
  await page.getByRole('button', { name: 'Continue to renovation packages' }).click();
  await page.getByRole('checkbox', { name: /Deep renovation/ }).check();
  await page.getByRole('button', { name: 'Pick your own measures' }).click();
  await page.getByLabel('Package name').fill('Just walls');
  await page.getByRole('checkbox', { name: 'Lime-cement render, 20 mm + Facade stone wool board, 200 mm' }).check();
  await check(page, 'Own renovation package');
  await page.getByRole('button', { name: 'Add package' }).click();
  await page.getByRole('button', { name: 'Renovate in stages' }).click();
  await check(page, 'Staged renovation package');
  await page.getByLabel('Package name').fill('Envelope now, heat pump later');
  await page.getByRole('button', { name: 'Add package' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'with 3 packages' })).toBeVisible();
  await check(page, 'Renovation packages');
  await page.getByRole('button', { name: 'Continue to weather' }).click();
  await page.getByRole('button', { name: 'Continue to simulation engines' }).click();
  await page.getByRole('button', { name: 'Continue to download' }).click();
  await expect(page.getByText(/3 packages, over 50 years at 3 % a year/)).toBeVisible();
});
