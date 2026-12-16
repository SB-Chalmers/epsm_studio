// @vitest-environment jsdom
// SPDX-License-Identifier: MIT
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CatalogueEditor } from '../components/CatalogueEditor';
import type { CatalogueItem, MaterialCarbonReference } from '../domain/types';

const record = (id: string, kind: string, properties: CatalogueItem['properties'] = {}): CatalogueItem => ({ id, kind: kind as CatalogueItem['kind'], name: id, category: 'Structure', description: 'Test definition', source: 'Original source', version: 'fixture-1', properties });
const material = record('Concrete', 'material', { conductivity: 1.7, density: 2300, specificHeat: 880, thermalAbsorptance: .9, retainedSourceCode: 'source:A' });
const carbon: MaterialCarbonReference = { resourceId: 'resource-1', name: 'Pinned factor', dataMaterialId: 'material-1', datasetVersion: 'v1', indicator: 'GWP', unit: 'kg CO₂e/kg', mapping: 'proxy', referenceDensity: 2300, factors: { typical: { A1A3: .2, A4: .01, 'A5.1': null }, conservative: { A1A3: .3, A4: .01, 'A5.1': null } }, sourceUrl: 'https://example.org/carbon', dataRevision: 'revision-1' };
afterEach(cleanup);

describe('structured catalogue authoring', () => {
  it('keeps cleared optional numbers absent, preserves source factors and retains unknown properties', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<CatalogueEditor item={{ ...material, carbonReference: carbon }} records={[material]} onSave={onSave} onCancel={() => undefined} />);
    fireEvent.change(screen.getByLabelText('Thermal absorptance · fraction'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Density · kg/m³'), { target: { value: '2500' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save definition' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
    const output = onSave.mock.calls[0][0] as CatalogueItem;
    expect(output.properties.density).toBe(2500); expect(output.properties).not.toHaveProperty('thermalAbsorptance');
    expect(output.properties.retainedSourceCode).toBe('source:A'); expect(output.carbonReference).toEqual(carbon);
    expect(material.properties.density).toBe(2300);
  });
  it('validates required numbers without coercing empty inputs to zero', async () => {
    const onSave = vi.fn();
    render(<CatalogueEditor item={material} records={[material]} onSave={onSave} onCancel={() => undefined} />);
    fireEvent.change(screen.getByLabelText('Conductivity · W/(m K)'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save definition' }));
    await screen.findByRole('alert');
    expect(screen.getByLabelText('Conductivity · W/(m K)')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Conductivity · W/(m K)')).toHaveValue(null);
    expect(onSave).not.toHaveBeenCalled();
  });
  it('edits parallel material shares and stores their millimetre inputs in metres', async () => {
    const secondMaterial = { ...material, id: 'Timber', name: 'Timber' };
    const layer = { ...record('Composite layer', 'layer', { 'Thickness (mm)': 100, Composition: 'Homogeneous' }), materialSlots: [{ materialId: material.id, areaFraction: 1, thickness: .1 }] };
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<CatalogueEditor item={layer} records={[material, secondMaterial]} onSave={onSave} onCancel={() => undefined} />);
    fireEvent.change(screen.getByLabelText('Area fraction · 0–1'), { target: { value: '.4' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add material share' }));
    fireEvent.change(screen.getAllByLabelText('Opaque material')[1], { target: { value: secondMaterial.id } });
    fireEvent.change(screen.getAllByLabelText('Area fraction · 0–1')[1], { target: { value: '.7' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save definition' }));
    await screen.findByRole('alert'); expect(onSave).not.toHaveBeenCalled();
    fireEvent.change(screen.getAllByLabelText('Area fraction · 0–1')[1], { target: { value: '.6' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save definition' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
    expect(onSave.mock.calls[0][0]).toMatchObject({ properties: { Composition: 'Composite' }, materialSlots: [{ materialId: material.id, areaFraction: .4, thickness: .1 }, { materialId: secondMaterial.id, areaFraction: .6, thickness: .1 }] });
  });
  it('preserves outside-to-inside ordering on composition moves', async () => {
    const first = { ...record('Outer layer', 'layer', { 'Thickness (mm)': 20 }), materialSlots: [{ materialId: material.id, areaFraction: 1, thickness: .02 }] };
    const second = { ...record('Inner layer', 'layer', { 'Thickness (mm)': 80 }), materialSlots: [{ materialId: material.id, areaFraction: 1, thickness: .08 }] };
    const component = { ...record('Wall skin', 'component', { Application: 'EXT_WALL', 'Shearing layer': 'Skin' }), references: [{ id: first.id, position: 0 }, { id: second.id, position: 1 }] };
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<CatalogueEditor item={component} records={[material, first, second]} onSave={onSave} onCancel={() => undefined} />);
    fireEvent.click(screen.getByRole('button', { name: 'Move composition item 2 up' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save definition' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
    expect(onSave.mock.calls[0][0].references).toEqual([{ id: second.id, position: 0 }, { id: first.id, position: 1 }]);
  });
  it('keeps drafts visible after a rejected save and disables actions while saving', async () => {
    let rejectSave: (error: Error) => void = () => undefined;
    const onSave = vi.fn(() => new Promise<void>((_, reject) => { rejectSave = reject; }));
    render(<CatalogueEditor item={material} records={[material]} onSave={onSave} onCancel={() => undefined} />);
    fireEvent.change(screen.getByLabelText('Name · required'), { target: { value: 'My edited concrete' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save definition' }));
    expect(screen.getByRole('button', { name: 'Saving definition…' })).toBeDisabled(); expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    rejectSave(new Error('Revision conflict'));
    await screen.findByText(/Revision conflict/);
    expect(screen.getByLabelText('Name · required')).toHaveValue('My edited concrete'); expect(screen.getByRole('button', { name: 'Save definition' })).toBeEnabled();
  });
  it('keeps glazing and whole-window performance separate', async () => {
    const glazing = record('Explicit glass', 'glazing', { conductivity: 1, solarTransmittance: .7 });
    const mounted = render(<CatalogueEditor item={glazing} records={[glazing]} onSave={vi.fn()} onCancel={() => undefined} />);
    expect(screen.getByLabelText('Solar transmittance · fraction')).toHaveValue(.7);
    expect(screen.queryByLabelText('Solar heat gain coefficient · fraction')).toBeNull();
    expect(screen.getByText(/layered glazing assembly and engine handoff are not supported/)).toBeVisible();
    mounted.unmount();
    const window = record('Whole window', 'window', { uValue: 1.1, shgc: .5, vt: .65 });
    render(<CatalogueEditor item={window} records={[window]} onSave={vi.fn()} onCancel={() => undefined} />);
    expect(screen.getByLabelText('Whole-window Uw · W/(m² K)')).toHaveValue(1.1);
    expect(screen.queryByLabelText('Solar transmittance · fraction')).toBeNull();
  });
  it('requires unique construction roles and keeps the role with a reordered reference', async () => {
    const wall = record('Wall', 'element', { Application: 'EXT_WALL' }), roof = record('Roof', 'element', { Application: 'ROOF' });
    const set = { ...record('Envelope', 'construction-set'), references: [{ id: wall.id, position: 0, role: 'EXT_WALL' }, { id: wall.id, position: 1, role: 'EXT_WALL' }] };
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<CatalogueEditor item={set} records={[wall, roof]} onSave={onSave} onCancel={() => undefined} />);
    fireEvent.click(screen.getByRole('button', { name: 'Save definition' }));
    await screen.findByRole('alert'); expect(onSave).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Composition item 2'), { target: { value: roof.id } });
    fireEvent.change(screen.getByLabelText('Construction role 2'), { target: { value: 'ROOF' } });
    fireEvent.click(screen.getByRole('button', { name: 'Move composition item 2 up' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save definition' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
    expect(onSave.mock.calls[0][0].references).toEqual([{ id: roof.id, role: 'ROOF', position: 0 }, { id: wall.id, role: 'EXT_WALL', position: 1 }]);
  });
  it('retains inherited archetype links until they are explicitly replaced with one construction set', async () => {
    const wall = record('Wall', 'element'), set = record('Envelope', 'construction-set');
    const archetype = { ...record('Reference archetype', 'archetype', { Era: 'SE.02', State: 'existing' }), references: [{ id: wall.id, position: 0, role: 'EXT_WALL' }] };
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<CatalogueEditor item={archetype} records={[wall, set]} onSave={onSave} onCancel={() => undefined} />);
    expect(screen.getByText(/inherited archetype links directly to elements/)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Save definition' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
    expect(onSave.mock.calls[0][0].references).toEqual(archetype.references);
    fireEvent.click(screen.getByRole('button', { name: 'Replace legacy links with a construction set' }));
    fireEvent.change(screen.getByLabelText('Construction set definition'), { target: { value: set.id } });
    fireEvent.click(screen.getByRole('button', { name: 'Save definition' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(2));
    expect(onSave.mock.calls[1][0].references).toEqual([{ id: set.id, position: 0 }]);
  });
  it('edits duplicated mixed-reference archetypes using only their authoritative construction set', async () => {
    const wall = record('Wall', 'element'), roof = record('Roof', 'element'), floor = record('Floor', 'element'), set = record('Envelope', 'construction-set');
    const archetype = { ...record('Duplicated archetype', 'archetype', { Era: 'SE.02', State: 'existing' }), references: [{ id: set.id, position: 0, role: 'Construction set' }, { id: wall.id, position: 1, role: 'External wall' }, { id: roof.id, position: 2, role: 'Roof' }, { id: floor.id, position: 3, role: 'Ground floor' }] };
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<CatalogueEditor item={archetype} records={[wall, roof, floor, set]} onSave={onSave} onCancel={() => undefined} />);
    expect(screen.getAllByLabelText('Construction set definition')).toHaveLength(1);
    expect(screen.getByText(/compatibility inspection links, not additional physical composition/)).toBeVisible();
    fireEvent.change(screen.getByLabelText('Name · required'), { target: { value: 'My edited archetype' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save definition' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
    expect(onSave.mock.calls[0][0]).toMatchObject({ name: 'My edited archetype', references: [{ id: set.id, position: 0, role: 'Construction set' }] });
    expect(onSave.mock.calls[0][0].references).toHaveLength(1);
    expect(archetype.references).toHaveLength(4);
  });
  it('offers exactly the roughness values supported by the current Data contract', () => {
    render(<CatalogueEditor item={material} records={[material]} onSave={vi.fn()} onCancel={() => undefined} />);
    const roughness = screen.getByLabelText('Surface roughness') as HTMLSelectElement;
    expect([...roughness.options].map(option => option.value)).toEqual(['', 'Smooth', 'MediumSmooth', 'MediumRough', 'Rough', 'VeryRough']);
  });
});
