// SPDX-License-Identifier: MIT
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import data from '../data/epsm-data-catalogue.json';
import { catalogueItems, type DataCatalogueExport } from '../data/epsmData';
import { LayerSection, describeLayer, drawnShares, materialStyle, sectionLayout } from '../components/LayerSection';
import { BuildingDiagram, INTERNAL_COLOUR, uValueColour } from '../components/BuildingDiagram';
import type { SectionLayer } from '../domain/types';

const items = catalogueItems(data as unknown as DataCatalogueExport);
const wall: SectionLayer[] = [
  { name: 'Brick + Mortar', thickness: 0.12, materials: [{ id: 'material:brick', name: 'Clay brick', fraction: 0.85 }, { id: 'material:mortar', name: 'Mortar', fraction: 0.15 }] },
  { name: 'Mineral wool, 145 mm', thickness: 0.145, materials: [{ id: 'material:wool', name: 'Mineral wool', fraction: 1 }] },
  { name: 'Vapour barrier', thickness: 0.0002, materials: [{ id: 'material:pe', name: 'Polyethylene vapour barrier', fraction: 1 }] },
  { name: 'Gypsum board, 13 mm', thickness: 0.013, materials: [{ id: 'material:gypsum', name: 'Gypsum plasterboard', fraction: 1 }] },
];

describe('construction drawings', () => {
  it("carry each layer's materials and shares from EPSM Data's export", () => {
    const constructions = items.filter(item => item.kind === 'construction');
    for (const item of constructions) for (const layer of item.layers ?? []) {
      expect(layer.materials.length).toBeGreaterThan(0);
      expect(layer.materials.reduce((sum, m) => sum + m.fraction, 0)).toBeCloseTo(1, 6);
    }
    expect(constructions.some(item => item.layers?.some(layer => layer.materials.length > 1))).toBe(true);
    const building = items.find(item => item.kind === 'building-type' && item.parts?.some(part => part.role === 'EXT_WALL'))!;
    const outerWall = building.parts!.find(part => part.role === 'EXT_WALL')!;
    expect(outerWall.layers?.length).toBeGreaterThan(0);
    expect(building.parts!.find(part => part.role === 'WINDOW')?.layers).toBeUndefined();
  });

  it('draws walls across with the outside on the left, and floors as a stack with the ground below', () => {
    expect(sectionLayout('EXT_WALL')).toMatchObject({ wall: true, start: 'Outside', end: 'Room' });
    expect(sectionLayout('GROUND_FLOOR', 'outside_to_inside')).toMatchObject({ wall: false, firstAtStart: false, start: 'Room', end: 'Ground' });
    expect(sectionLayout('TOP_FLOOR')).toMatchObject({ wall: false, firstAtStart: true, start: 'Attic' });
    expect(sectionLayout('INTERMEDIATE_FLOOR', 'top_to_bottom').firstAtStart).toBe(true);
    expect(sectionLayout('INTERMEDIATE_FLOOR', 'bottom_to_top').firstAtStart).toBe(false);
  });

  it('draws to scale but keeps thin membranes visible', () => {
    const shares = drawnShares(wall);
    expect(shares.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
    expect(shares[2]).toBeGreaterThan(0.02);
    expect(shares[1] / shares[0]).toBeCloseTo(0.145 / 0.12, 6);
  });

  it('hatches materials by kind', () => {
    expect(materialStyle('Mineral wool').kind).toBe('Insulation');
    expect(materialStyle('Expanded plastic, 100 mm').kind).toBe('Rigid foam insulation');
    expect(materialStyle('Clay brick').kind).toBe('Masonry');
    expect(materialStyle('Reinforced concrete, 2300 kg/m³').kind).toBe('Concrete');
    expect(materialStyle('Lime-cement plaster').kind).toBe('Board or plaster');
    expect(materialStyle('Lime-cement masonry mortar').kind).toBe('Board or plaster');
    expect(materialStyle('Cement-bonded wood-wool acoustic board').kind).toBe('Timber');
    expect(materialStyle('Polyethylene vapour barrier').kind).toBe('Membrane');
    expect(materialStyle('Something new').kind).toBe('Other material');
  });

  it('describes each layer for screen readers and opens its material on click or Enter', () => {
    const open = vi.fn();
    render(<LayerSection layers={wall} role="EXT_WALL" label="external wall" onOpenMaterial={open}/>);
    expect(screen.getByRole('group', { name: /Cross-section of external wall: 4 layers, 278 mm in all/ })).toBeInTheDocument();
    const layers = screen.getAllByRole('button');
    expect(layers).toHaveLength(4);
    expect(layers[0]).toHaveAccessibleName(/Layer 1: Brick \+ Mortar, 120 mm \(Clay brick 85 %, Mortar 15 %\)/);
    fireEvent.mouseEnter(layers[1]);
    expect(document.querySelector('.section-reading')).toHaveTextContent(describeLayer(wall[1], 1));
    fireEvent.click(layers[1]);
    expect(open).toHaveBeenCalledWith('material:wool');
    fireEvent.keyDown(layers[3], { key: 'Enter' });
    expect(open).toHaveBeenLastCalledWith('material:gypsum');
  });

  it('colours a building type by U-value, internal parts neutral, and links parts to their constructions', () => {
    expect(uValueColour(0.1)).toBe('rgb(46,125,103)');
    expect(uValueColour(3)).toBe('rgb(192,74,52)');
    const building = items.find(item => item.kind === 'building-type' && item.parts?.some(part => part.role === 'INTERMEDIATE_FLOOR'))!;
    const open = vi.fn(), active = vi.fn();
    render(<BuildingDiagram parts={building.parts!} active={null} onActive={active} onOpen={open}/>);
    const floor = screen.getByRole('button', { name: /^Floor between storeys/ });
    expect(floor.getAttribute('fill')).toBe(INTERNAL_COLOUR);
    const wallPart = screen.getByRole('button', { name: /^External wall, U-value/ });
    expect(wallPart.getAttribute('fill')).toMatch(/^rgb\(/);
    fireEvent.mouseEnter(wallPart);
    expect(active).toHaveBeenCalledWith('EXT_WALL');
    fireEvent.click(wallPart);
    expect(open).toHaveBeenCalledWith(expect.objectContaining({ role: 'EXT_WALL', recordKind: 'construction' }));
  });
});
