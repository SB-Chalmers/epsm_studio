// SPDX-License-Identifier: MIT
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Scene } from 'epsm_viewer';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { BuildingPreview, scenePlanPolygons } from './BuildingPreview';

const mockViewer = vi.hoisted(() => ({ setScene: vi.fn(), setSelection: vi.fn(), fit: vi.fn(), dispose: vi.fn() }));
vi.mock('epsm_viewer', async importOriginal => ({ ...await importOriginal<typeof import('epsm_viewer')>(), mountViewer: vi.fn(() => mockViewer) }));
const scene: Scene = {
  schema: 'epsm.scene/1', units: 'm', up_axis: 'Z', objects: [], report: {}, diagnostics: {}, internal_mass: {},
  preparation: { cleaned_geometry: { type: 'Polygon', coordinates: [[[0, 0], [20, 0], [20, 16], [0, 16], [0, 0]], [[5, 5], [5, 11], [15, 11], [15, 5], [5, 5]]] } },
};
const roofScene: Scene = { ...scene, preparation: null, objects: [{ id: 'roof', name: 'Roof', kind: 'surface', vertices: [[0, 0, 9], [20, 0, 9], [20, 16, 9], [0, 16, 9]], holes: [[[5, 5, 9], [5, 11, 9], [15, 11, 9], [15, 5, 9]]], metadata: { surface_type: 'Roof' } }] };

describe('Pocket CAD building preview', () => {
  afterEach(cleanup);
  beforeEach(() => vi.clearAllMocks());
  it('retains courtyard holes from the owner footprint without changing the input', () => {
    const original = JSON.stringify(scene);
    expect(scenePlanPolygons(scene)).toHaveLength(1);
    expect(scenePlanPolygons(scene)[0].rings).toHaveLength(2);
    render(<BuildingPreview scene={scene} caption="Enclosed courtyard" />);
    fireEvent.click(screen.getByRole('button', { name: 'Plan' }));
    expect(screen.getByRole('img', { name: 'Enclosed courtyard · plan projected from owner geometry' })).toBeInTheDocument();
    expect(screen.getByText('Drawing extent 20 × 16 m')).toBeInTheDocument();
    expect(JSON.stringify(scene)).toBe(original);
  });
  it('projects each multipart owner polygon independently', () => {
    const multipart: Scene = { ...scene, preparation: { cleaned_geometry: { type: 'MultiPolygon', coordinates: [[[[0, 0], [8, 0], [8, 4], [0, 4]]], [[[10, 0], [14, 0], [14, 9], [10, 9]]]] } } };
    expect(scenePlanPolygons(multipart)).toHaveLength(2);
  });
  it('uses roofs with holes when an owner has not provided a prepared footprint', () => {
    expect(scenePlanPolygons(roofScene)[0].rings).toHaveLength(2);
  });
  it('starts with an isometric drawing of owner faces that preserves roof openings', () => {
    const { container } = render(<BuildingPreview scene={roofScene} caption="Courtyard" />);
    expect(screen.getByRole('img', { name: 'Courtyard · isometric projection of owner geometry' })).toBeInTheDocument();
    expect(container.querySelector('.nb-building-isometric-faces path')).toHaveAttribute('fill-rule', 'evenodd');
    expect(container.querySelector('.nb-building-isometric-faces path')?.getAttribute('d')?.match(/M/g)).toHaveLength(2);
  });
  it('provides compact isometric cards without adding competing preview controls', () => {
    render(<BuildingPreview scene={roofScene} caption="Courtyard" compact />);
    expect(screen.getByRole('img', { name: 'Courtyard · isometric projection of owner geometry' })).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
  it('discloses the native viewer and inspector after selection', () => {
    render(<BuildingPreview scene={scene} caption="Courtyard" />);
    fireEvent.click(screen.getByRole('button', { name: 'Interactive 3D' }));
    expect(screen.getByRole('button', { name: 'Interactive 3D' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Fit building' }));
    expect(mockViewer.fit).toHaveBeenCalledWith(false);
    fireEvent.click(screen.getByRole('button', { name: 'Inspect surfaces and details' }));
    expect(screen.getByRole('button', { name: 'Hide geometry inspector' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(/does not establish physical readiness/)).toBeInTheDocument();
  });
  it('keeps an owner failure visible instead of drawing a fabricated replacement', () => {
    render(<BuildingPreview scene={null} caption="H shape" error="Courtyard roof is unsupported" />);
    expect(screen.getByRole('alert')).toHaveTextContent('Courtyard roof is unsupported');
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });
  it.each(['rectangle', 'l-shape', 'u-shape', 't-shape', 'h-shape', 'courtyard', 'multipart', 'roof-flat', 'roof-mono_pitch', 'roof-gable', 'roof-hip'])('draws the actual Core-generated %s fixture through the public viewer contract', name => {
    const fixture = JSON.parse(readFileSync(resolve('public/building-authoring', `${name}.scene.json`), 'utf8')) as Scene;
    const original = JSON.stringify(fixture);
    const { container } = render(<BuildingPreview scene={fixture} caption={name} compact />);
    expect(screen.getByRole('img', { name: `${name} · isometric projection of owner geometry` })).toBeInTheDocument();
    expect(container.querySelectorAll('.nb-building-isometric-faces path').length).toBeGreaterThan(5);
    expect(JSON.stringify(fixture)).toBe(original);
    if (name === 'courtyard') {
      // This public owner export tiles the roof around the void rather than
      // emitting a single roof with a hole. The projection must retain the gap.
      const polygons = scenePlanPolygons(fixture);
      const points = polygons.flatMap(part => part.rings.flat());
      const centre = [(Math.min(...points.map(point => point[0])) + Math.max(...points.map(point => point[0]))) / 2, (Math.min(...points.map(point => point[1])) + Math.max(...points.map(point => point[1]))) / 2];
      const containsCentre = (ring: [number, number][]) => {
        let inside = false;
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
          const a = ring[i], b = ring[j];
          if ((a[1] > centre[1]) !== (b[1] > centre[1]) && centre[0] < (b[0] - a[0]) * (centre[1] - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
        }
        return inside;
      };
      expect(polygons.some(part => containsCentre(part.rings[0]))).toBe(false);
    }
    if (name === 'multipart') expect(scenePlanPolygons(fixture).length).toBeGreaterThan(1);
  });
});
