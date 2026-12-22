// SPDX-License-Identifier: MIT
import { describe, expect, it } from 'vitest';
import { ROOFS, SHAPES, holesError, roofError, shapeDefaults, shapeError, shapeOutline, withRoofShape, workflowRoof } from '../domain/buildingShapes';
import { polygonArea, polygonError } from '../domain/geometry';
import { draftBuilding } from '../components/spatial';
import { subjectFor } from '../study/subjects';

describe('predefined footprints', () => {
  it('gives a valid outline, centred on the origin, for every shape at its defaults', () => {
    for (const shape of SHAPES) {
      const outline = shapeOutline(shape.id, shapeDefaults(shape.id));
      expect(outline, shape.id).not.toBeNull();
      expect(polygonError(outline!.exterior), shape.id).toBeNull();
      expect(holesError(outline!.exterior, outline!.holes), shape.id).toBeNull();
      const xs = outline!.exterior.map(p => p[0]);
      expect(Math.min(...xs) + Math.max(...xs), shape.id).toBeCloseTo(0);
    }
  });

  it('follows the dimensions of EPSM Core’s footprint factories', () => {
    const area = (id: Parameters<typeof shapeOutline>[0], d: Record<string, number>) => {
      const outline = shapeOutline(id, d)!;
      return polygonArea(outline.exterior) - outline.holes.reduce((sum, hole) => sum + polygonArea(hole), 0);
    };
    expect(area('rectangle', { length: 24, width: 12 })).toBeCloseTo(288);
    expect(area('l-shape', { length: 30, width: 20, cutLength: 18, cutWidth: 10 })).toBeCloseTo(600 - 180);
    expect(area('u-shape', { length: 30, width: 20, notchLength: 14, notchDepth: 10 })).toBeCloseTo(600 - 140);
    expect(area('t-shape', { length: 30, width: 20, stemWidth: 10, crossbarDepth: 10 })).toBeCloseTo(300 + 100);
    expect(area('h-shape', { length: 30, width: 20, wingWidth: 10, bridgeDepth: 8 })).toBeCloseTo(200 * 2 + 10 * 8);
    expect(area('courtyard', { length: 40, width: 30, yardLength: 24, yardWidth: 14 })).toBeCloseTo(1200 - 336);
  });

  it('says why dimensions don’t fit instead of drawing a broken outline', () => {
    expect(shapeError('l-shape', { length: 20, width: 20, cutLength: 20, cutWidth: 5 })).toMatch(/north wing/);
    expect(shapeError('courtyard', { length: 20, width: 20, yardLength: 19.5, yardWidth: 5 })).toMatch(/east and west/);
    expect(shapeError('rectangle', { length: 0, width: 5 })).toMatch(/positive length/);
    expect(shapeOutline('u-shape', { length: 10, width: 10, notchLength: 10, notchDepth: 5 })).toBeNull();
  });
});

describe('roof shapes', () => {
  it('offers Core’s four roof shapes', () => {
    expect(ROOFS.map(roof => roof.id)).toEqual(['flat', 'mono_pitch', 'gable', 'hip']);
  });

  it('fills in a default pitch and keeps the user’s pitch when the shape changes', () => {
    expect(withRoofShape(undefined, 'gable')).toEqual({ shape: 'gable', pitchDeg: 30, directionDeg: null });
    expect(withRoofShape({ shape: 'gable', pitchDeg: 40, directionDeg: 90 }, 'mono_pitch')).toEqual({ shape: 'mono_pitch', pitchDeg: 40, directionDeg: 90 });
    expect(withRoofShape({ shape: 'gable', pitchDeg: 40, directionDeg: 90 }, 'hip')).toEqual({ shape: 'hip', pitchDeg: 40, directionDeg: null });
    expect(withRoofShape({ shape: 'gable', pitchDeg: 40 }, 'flat')).toEqual({ shape: 'flat' });
  });

  it('refuses pitches Core refuses', () => {
    expect(roofError({ shape: 'gable', pitchDeg: 80 })).toMatch(/less than 80/);
    expect(roofError({ shape: 'gable', pitchDeg: 0 })).toMatch(/more than 0/);
    expect(roofError({ shape: 'mono_pitch', pitchDeg: 20, directionDeg: 360 })).toMatch(/direction/);
    expect(roofError({ shape: 'hip', pitchDeg: 25 })).toBeNull();
  });

  it('writes the roof as epsm_workflows reads it, and nothing for a flat roof', () => {
    expect(workflowRoof(undefined)).toBeNull();
    expect(workflowRoof({ shape: 'flat' })).toBeNull();
    expect(workflowRoof({ shape: 'gable', pitchDeg: 30, directionDeg: 90 })).toEqual({ shape: 'gable', pitch_deg: 30, direction_deg: 90 });
    // Hip roofs have no direction in Core.
    expect(workflowRoof({ shape: 'hip', pitchDeg: 25, directionDeg: 90 })).toEqual({ shape: 'hip', pitch_deg: 25 });
  });
});

describe('a study building drawn from a shape', () => {
  it('carries its courtyard and roof into the drawn subject', () => {
    const outline = shapeOutline('courtyard', { length: 40, width: 30, yardLength: 24, yardWidth: 14 })!;
    const building = { ...draftBuilding('Courtyard block', outline.exterior, 'local', 6, 2, outline.holes), id: 'b-court', roof: { shape: 'gable' as const, pitchDeg: 30 } };
    const source = subjectFor(building).source as { footprint: { exterior: number[][]; holes: number[][][] }; geometry: Record<string, unknown> };
    expect(source.footprint.holes).toEqual([[[-12, -7], [-12, 7], [12, 7], [12, -7]]]);
    expect(source.geometry).toEqual({ storeys: 2, storey_height_m: 3, roof: { shape: 'gable', pitch_deg: 30 } });
    // Heated floor area leaves the yard out.
    expect(building.fields.area.value).toBe((1200 - 336) * 2);
  });
});
