// SPDX-License-Identifier: MIT
import { describe, expect, it } from 'vitest';
import { prepareScene } from '@sb-chalmers/epsm-viewer';
import { clipConvex, longestSideAzimuth, roofSketch } from '../components/roofSketch';
import { buildPreviewScene } from '../components/ScenePreview';
import { draftBuilding } from '../components/spatial';
import { SHAPES, shapeDefaults, shapeOutline } from '../domain/buildingShapes';
import type { Point, RoofChoice } from '../domain/types';

const RECT: Point[] = [[-12, -6], [12, -6], [12, 6], [-12, 6]];
const tan = (deg: number) => Math.tan(deg * Math.PI / 180);
const planArea = (face: number[][]) => Math.abs(face.reduce((sum, p, i) => { const q = face[(i + 1) % face.length]; return sum + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);

describe('the roof sketch in the 3D preview', () => {
  it('draws nothing for a flat roof', () => {
    expect(roofSketch(RECT, [], 6, undefined)).toBeNull();
    expect(roofSketch(RECT, [], 6, { shape: 'flat' })).toBeNull();
  });

  it('puts a gable ridge along the longest side at half the span times the pitch', () => {
    const sketch = roofSketch(RECT, [], 6, { shape: 'gable', pitchDeg: 30 })!;
    expect(longestSideAzimuth(RECT)).toBeCloseTo(90);
    expect(sketch.heightAt([0, 0])).toBeCloseTo(6 + 6 * tan(30));
    expect(sketch.heightAt([10, 0])).toBeCloseTo(6 + 6 * tan(30));
    expect(sketch.heightAt([0, -6])).toBeCloseTo(6);
    // The two slopes cover the whole footprint.
    expect(sketch.faces.reduce((sum, face) => sum + planArea(face), 0)).toBeCloseTo(288);
    // The east and west walls are gable ends: they break at the ridge.
    expect(sketch.breaks([12, -6], [12, 6])).toHaveLength(3);
    expect(sketch.breaks([-12, -6], [12, -6])).toHaveLength(2);
  });

  it('turns the ridge with the direction', () => {
    const sketch = roofSketch(RECT, [], 6, { shape: 'gable', pitchDeg: 30, directionDeg: 0 })!;
    expect(sketch.heightAt([0, 0])).toBeCloseTo(6 + 12 * tan(30));
    expect(sketch.heightAt([12, 0])).toBeCloseTo(6);
  });

  it('raises a mono-pitch roof towards its direction', () => {
    const sketch = roofSketch(RECT, [], 6, { shape: 'mono_pitch', pitchDeg: 15, directionDeg: 0 })!;
    expect(sketch.heightAt([0, -6])).toBeCloseTo(6);
    expect(sketch.heightAt([0, 6])).toBeCloseTo(6 + 12 * tan(15));
  });

  it('slopes a hip roof on every side', () => {
    const sketch = roofSketch(RECT, [], 6, { shape: 'hip', pitchDeg: 25 })!;
    for (const edge of [[0, -6], [0, 6], [-12, 0], [12, 0]] as Point[]) expect(sketch.heightAt(edge)).toBeCloseTo(6);
    expect(sketch.heightAt([0, 0])).toBeCloseTo(6 + 6 * tan(25));
    expect(sketch.faces.reduce((sum, face) => sum + planArea(face), 0)).toBeCloseTo(288);
    // A tall, narrow plan turns the ridge north–south.
    const tall = roofSketch(RECT.map(([x, y]) => [y, x] as Point), [], 6, { shape: 'hip', pitchDeg: 25 })!;
    expect(tall.heightAt([0, 5])).toBeCloseTo(6 + 6 * tan(25));
  });

  it('leaves courtyards open', () => {
    const outline = shapeOutline('courtyard', shapeDefaults('courtyard'))!;
    const sketch = roofSketch(outline.exterior, outline.holes, 6, { shape: 'gable', pitchDeg: 30 })!;
    expect(sketch.faces.reduce((sum, face) => sum + planArea(face), 0)).toBeCloseTo(1200 - 336);
  });

  it('clips a polygon to a convex region', () => {
    expect(clipConvex([[0, 0], [4, 0], [4, 4], [0, 4]], [[2, -1], [6, -1], [6, 6], [2, 6]])).toHaveLength(4);
  });

  it('gives the viewer planar surfaces for every shape and roof', () => {
    const roofs: RoofChoice[] = [{ shape: 'mono_pitch', pitchDeg: 15, directionDeg: 200 }, { shape: 'gable', pitchDeg: 35 }, { shape: 'gable', pitchDeg: 30, directionDeg: 33 }, { shape: 'hip', pitchDeg: 25 }];
    for (const shape of SHAPES) for (const roof of roofs) {
      const outline = shapeOutline(shape.id, shapeDefaults(shape.id))!;
      const building = { ...draftBuilding(shape.label, outline.exterior, 'local', 6, 2, outline.holes), roof };
      const scene = buildPreviewScene([building]);
      expect(() => prepareScene(scene), `${shape.id} ${roof.shape}`).not.toThrow();
      expect(scene.objects.filter(object => object.metadata.surface_type === 'Roof').length, `${shape.id} ${roof.shape}`).toBeGreaterThan(1);
    }
  });
});
