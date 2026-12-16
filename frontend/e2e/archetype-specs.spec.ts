// SPDX-License-Identifier: MIT
import { expect, test, type Locator, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';

test.use({ launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } });

const sourceName = 'MF SE.02 · existing';
const authoredName = 'Alex · partial archetype specifications';
const copyName = 'Alex · independent archetype specifications';

async function signIn(page: Page) {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Login with Chalmers CID', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Welcome back, Alex.', exact: true })).toBeVisible();
}

async function checkPersistedInputs(editor: Locator, heating: string, infiltration: string) {
  await expect(editor.getByLabel('Operating profile ID', { exact: true })).toHaveValue('project:alex-operating');
  await expect(editor.getByLabel('Occupant density · people/m²', { exact: true })).toHaveValue('0');
  await expect(editor.getByLabel('Equipment gains · W/m²', { exact: true })).toHaveValue('');
  await expect(editor.getByLabel('Cooling enabled', { exact: true })).toHaveValue('false');
  await expect(editor.getByLabel('Heating setpoint constant · °C', { exact: true })).toHaveValue(heating);
  await expect(editor.getByLabel('Cooling setpoint constant · °C', { exact: true })).toHaveValue('26');
  await expect(editor.getByLabel('HVAC template ID', { exact: true })).toHaveValue('project:alex-hvac');
  await expect(editor.getByLabel('Mechanical ventilation · L/(s m²)', { exact: true })).toHaveValue('0.35');
  await expect(editor.getByLabel('Sensible heat recovery · fraction', { exact: true })).toHaveValue('');
  await expect(editor.getByLabel('Infiltration · ACH', { exact: true })).toHaveValue(infiltration);
  await expect(editor.getByLabel('Infiltration reference basis', { exact: true })).toHaveValue('conditioned_volume');
  await expect(editor.getByLabel('Thermal bridge uplift · fraction', { exact: true })).toHaveValue('');
}

async function capturePreview(page: Page, preview: Locator) {
  await mkdir('test-results/screenshots', { recursive: true });
  for (const [name, width, height] of [['desktop', 1440, 1000], ['mobile', 390, 844]] as const) {
    await page.setViewportSize({ width, height });
    await expect(preview).toBeVisible();
    await expect(page.getByRole('dialog', { name: 'Selected catalogue record', exact: true })).toHaveCount(0);
    await preview.locator('.archetype-spec-details').evaluate(element => element.scrollIntoView({ block: 'start' }));
    await page.screenshot({ path: `test-results/screenshots/archetype-specs-${name}.png`, animations: 'disabled' });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
}

test('optional archetype specifications retain provenance, unknowns and zeros across reload and independent private copies', async ({ page }) => {
  const browserErrors: string[] = [];
  page.on('pageerror', error => browserErrors.push(error.message));
  await page.route('https://**/*', route => route.abort());
  await signIn(page);
  await page.goto('/materials?tab=archetype&library=workspace');
  const catalogue = page.getByRole('list', { name: 'Archetypes catalogue', exact: true });
  await catalogue.getByRole('button', { name: `Edit ${sourceName}`, exact: true }).click();
  let editor = page.getByRole('dialog', { name: `Edit ${sourceName}`, exact: true });
  await editor.getByLabel('Name · required', { exact: true }).fill(authoredName);
  // The seeded example has explicitly illustrative definitions; remove them
  // before authoring partial sections so no scientific defaults slip through.
  await editor.getByRole('button', { name: 'Remove operating profile', exact: true }).click();
  await editor.getByRole('button', { name: 'Remove HVAC template', exact: true }).click();
  await editor.getByRole('button', { name: 'Remove envelope performance', exact: true }).click();

  await editor.getByRole('button', { name: 'Add operating profile', exact: true }).click();
  await expect(editor.getByLabel('Occupant density · people/m²', { exact: true })).toHaveValue('');
  await editor.getByLabel('Operating profile ID', { exact: true }).fill('project:alex-operating');
  await editor.getByLabel('Occupant density · people/m²', { exact: true }).fill('0');
  await editor.getByLabel('Cooling enabled', { exact: true }).selectOption({ label: 'Disabled' });
  await editor.getByLabel('Heating setpoint mode', { exact: true }).selectOption({ label: 'Constant' });
  await editor.getByLabel('Cooling setpoint mode', { exact: true }).selectOption({ label: 'Constant' });
  await editor.getByLabel('Heating setpoint constant · °C', { exact: true }).fill('22');
  await editor.getByLabel('Cooling setpoint constant · °C', { exact: true }).fill('21');
  await editor.getByLabel('Operating profile sources', { exact: true }).fill('project:operating-source');
  await editor.getByLabel('Operating profile notes', { exact: true }).fill('Declared partial operating assumptions; calendar unresolved.');

  await editor.getByRole('button', { name: 'Add HVAC template', exact: true }).click();
  await editor.getByLabel('HVAC template ID', { exact: true }).fill('project:alex-hvac');
  await editor.getByLabel('Mechanical ventilation · L/(s m²)', { exact: true }).fill('0.35');
  await editor.getByLabel('HVAC template sources', { exact: true }).fill('project:hvac-source');
  await editor.getByLabel('HVAC template notes', { exact: true }).fill('Installed topology and carrier remain unknown.');

  await editor.getByRole('button', { name: 'Add envelope performance', exact: true }).click();
  await editor.getByLabel('Infiltration unit', { exact: true }).selectOption({ label: 'Air changes per hour' });
  await editor.getByLabel('Infiltration · ACH', { exact: true }).fill('0');
  await editor.getByLabel('Infiltration reference basis', { exact: true }).selectOption('conditioned_volume');
  await editor.getByLabel('Envelope sources', { exact: true }).fill('project:envelope-source');
  await editor.getByLabel('Envelope notes', { exact: true }).fill('Known zero infiltration; thermal-bridge allowance not supplied.');

  // Reject a supplied contradiction without replacing unknown inputs with defaults.
  await editor.getByRole('button', { name: 'Save definition', exact: true }).click();
  await expect(editor.getByRole('alert')).toBeVisible();
  await expect(editor.getByRole('alert')).toContainText(/heating.*cooling/i);
  await expect(editor.getByLabel('Name · required', { exact: true })).toHaveValue(authoredName);
  await expect(editor.getByLabel('Heating setpoint constant · °C', { exact: true })).toHaveValue('22');
  await expect(editor.getByLabel('Infiltration · ACH', { exact: true })).toHaveValue('0');
  await editor.getByLabel('Heating setpoint constant · °C', { exact: true }).fill('20');
  await editor.getByLabel('Cooling setpoint constant · °C', { exact: true }).fill('26');
  await editor.getByRole('button', { name: 'Save definition', exact: true }).click();

  let preview = page.getByRole('dialog', { name: `Preview ${authoredName}`, exact: true });
  await expect(preview).toBeVisible();
  await expect(preview.getByText('Building specifications · 3/3 sections supplied.', { exact: false })).toBeVisible();
  const operating = preview.getByRole('region', { name: 'Operating profile specifications', exact: true });
  const hvac = preview.getByRole('region', { name: 'HVAC specifications', exact: true });
  const envelope = preview.getByRole('region', { name: 'Envelope performance specifications', exact: true });
  await expect(operating.getByText('project:alex-operating', { exact: true })).toBeVisible();
  await expect(operating.getByText('0', { exact: true })).toBeVisible();
  await expect(hvac.getByText('0.35', { exact: true })).toBeVisible();
  await expect(envelope.getByText('Conditioned volume', { exact: true })).toBeVisible();
  await expect(envelope.getByText('0', { exact: true })).toBeVisible();
  for (const [section, provenance] of [[operating, 'project:operating-source'], [hvac, 'project:hvac-source'], [envelope, 'project:envelope-source']] as const) {
    await section.getByText('Sources & notes', { exact: true }).click();
    await expect(section.getByText(provenance, { exact: true })).toBeVisible();
  }
  await expect(preview.getByText('These specifications are not used by the demonstration simulation.', { exact: false })).toBeVisible();
  await capturePreview(page, preview);
  const authoredUrl = page.url();
  await preview.getByRole('button', { name: 'Close dialog', exact: true }).click();
  await page.reload();
  await catalogue.getByRole('button', { name: `Edit ${authoredName}`, exact: true }).click();
  editor = page.getByRole('dialog', { name: `Edit ${authoredName}`, exact: true });
  await checkPersistedInputs(editor, '20', '0');
  await expect(editor.getByLabel('Envelope notes', { exact: true })).toHaveValue('Known zero infiltration; thermal-bridge allowance not supplied.');
  await editor.getByRole('button', { name: 'Cancel', exact: true }).click();

  await catalogue.getByRole('button', { name: `Preview ${authoredName}`, exact: true }).click();
  preview = page.getByRole('dialog', { name: `Preview ${authoredName}`, exact: true });
  await preview.getByRole('button', { name: `Duplicate ${authoredName}`, exact: true }).click();
  editor = page.getByRole('dialog', { name: `Edit ${authoredName} · copy`, exact: true });
  await checkPersistedInputs(editor, '20', '0');
  await editor.getByLabel('Name · required', { exact: true }).fill(copyName);
  await editor.getByLabel('Heating setpoint constant · °C', { exact: true }).fill('19');
  await editor.getByLabel('Infiltration · ACH', { exact: true }).fill('0.2');
  await editor.getByRole('button', { name: 'Save definition', exact: true }).click();
  preview = page.getByRole('dialog', { name: `Preview ${copyName}`, exact: true });
  await expect(preview).toBeVisible();
  const copyUrl = page.url();
  expect(copyUrl).not.toEqual(authoredUrl);
  await page.goto(authoredUrl);
  await catalogue.getByRole('button', { name: `Edit ${authoredName}`, exact: true }).click();
  editor = page.getByRole('dialog', { name: `Edit ${authoredName}`, exact: true });
  await checkPersistedInputs(editor, '20', '0');
  await editor.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.goto(copyUrl);
  await page.reload();
  await catalogue.getByRole('button', { name: `Edit ${copyName}`, exact: true }).click();
  editor = page.getByRole('dialog', { name: `Edit ${copyName}`, exact: true });
  await checkPersistedInputs(editor, '19', '0.2');
  await editor.getByRole('button', { name: 'Cancel', exact: true }).click();

  await page.getByRole('button', { name: 'User menu', exact: true }).click();
  await page.getByRole('button', { name: 'Preferences', exact: true }).click();
  await page.getByLabel('Switch demo account').selectOption({ label: 'Sam Berg' });
  await expect(page.getByRole('heading', { name: 'Welcome back, Sam.', exact: true })).toBeVisible();
  await page.goto(authoredUrl);
  await expect(catalogue.getByRole('button', { name: sourceName, exact: true })).toBeVisible();
  await expect(catalogue.getByRole('button', { name: authoredName, exact: true })).toHaveCount(0);
  await expect(catalogue.getByRole('button', { name: copyName, exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'User menu', exact: true }).click();
  await page.getByRole('button', { name: 'Preferences', exact: true }).click();
  await page.getByLabel('Switch demo account').selectOption({ label: 'Alex Lind' });
  await expect(page.getByRole('heading', { name: 'Welcome back, Alex.', exact: true })).toBeVisible();
  await page.goto(copyUrl);
  await catalogue.getByRole('button', { name: `Edit ${copyName}`, exact: true }).click();
  editor = page.getByRole('dialog', { name: `Edit ${copyName}`, exact: true });
  await checkPersistedInputs(editor, '19', '0.2');
  await editor.getByRole('button', { name: 'Cancel', exact: true }).click();

  // Removing two optional sections is a valid saved partial definition, and
  // must not remove the corresponding sections from the independent copy.
  await page.goto(authoredUrl);
  await catalogue.getByRole('button', { name: `Edit ${authoredName}`, exact: true }).click();
  editor = page.getByRole('dialog', { name: `Edit ${authoredName}`, exact: true });
  await editor.getByRole('button', { name: 'Remove HVAC template', exact: true }).click();
  await editor.getByRole('button', { name: 'Remove envelope performance', exact: true }).click();
  await editor.getByRole('button', { name: 'Save definition', exact: true }).click();
  preview = page.getByRole('dialog', { name: `Preview ${authoredName}`, exact: true });
  await expect(preview.getByText('Building specifications · 1/3 sections supplied.', { exact: false })).toBeVisible();
  await page.reload();
  await catalogue.getByRole('button', { name: `Edit ${authoredName}`, exact: true }).click();
  editor = page.getByRole('dialog', { name: `Edit ${authoredName}`, exact: true });
  await expect(editor.getByRole('button', { name: 'Add HVAC template', exact: true })).toBeVisible();
  await expect(editor.getByRole('button', { name: 'Add envelope performance', exact: true })).toBeVisible();
  await expect(editor.getByLabel('Occupant density · people/m²', { exact: true })).toHaveValue('0');
  await editor.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.goto(copyUrl);
  await catalogue.getByRole('button', { name: `Preview ${copyName}`, exact: true }).click();
  preview = page.getByRole('dialog', { name: `Preview ${copyName}`, exact: true });
  await expect(preview.getByText('Building specifications · 3/3 sections supplied.', { exact: false })).toBeVisible();
  expect(browserErrors).toEqual([]);
});
