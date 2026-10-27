// SPDX-License-Identifier: MIT
import { cleanup, render } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Scene, Vec3 } from 'epsm_viewer';
import { BuildingIsometricDrawing, scenePlanPolygons } from './BuildingPreview';

type Point = [number, number];
type OwnerFace = Scene['objects'][number];
const load = (name: string) => JSON.parse(readFileSync(resolve('public/building-authoring', `${name}.scene.json`), 'utf8')) as Scene;
const projection = ([x, y, z]: Vec3): Point => [(x - y) * Math.sqrt(3) / 2, (x + y) / 2 - z];
const average = (points: Point[]): Point => [points.reduce((sum, p) => sum + p[0], 0) / points.length, points.reduce((sum, p) => sum + p[1], 0) / points.length];
const roof = (face: OwnerFace) => /roof/i.test(String(face.metadata.surface_type ?? face.epjson?.surface_type ?? ''));

function insideRing(point: Point, ring: Point[]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if ((a[1] > point[1]) !== (b[1] > point[1]) && point[0] < (b[0] - a[0]) * (point[1] - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}
const inside = (point: Point, rings: Point[][]) => rings.reduce((result, ring) => result !== insideRing(point, ring), false);
const projectedRings = (face: OwnerFace) => [face.vertices, ...face.holes].map(ring => ring.map(projection));
const svgRings = (path: Element): Point[][] => (path.getAttribute('d') ?? '').split('Z').flatMap(ring => {
  const points = [...ring.matchAll(/[ML](-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/g)].map(match => [Number(match[1]), Number(match[2])] as Point);
  return points.length ? [points] : [];
});
const renderedFaces = (container: HTMLElement) => [...container.querySelectorAll('path[data-owner-object-id]')];

/** Independently intersect the view ray with each owner plane at this sample.
 * The ray projects to one point and travels toward the camera along (1,1,1).
 * Its greatest intersection parameter is the surface that must be painted last.
 */
function nearestFace(scene: Scene, point: Point) {
  const origin: Vec3 = [point[1] + point[0] / Math.sqrt(3), point[1] - point[0] / Math.sqrt(3), 0];
  return scene.objects.filter(face => face.kind !== 'context' && face.kind !== 'slab_visual'
    && inside(point, projectedRings(face))).map(face => {
    const normal = face.normal!;
    const denominator = normal[0] + normal[1] + normal[2];
    const distance = Math.abs(denominator) < 1e-8 ? -Infinity : normal.reduce((total, value, index) => total + value * (face.vertices[0][index] - origin[index]), 0) / denominator;
    return { face, distance };
  }).sort((a, b) => b.distance - a.distance)[0]?.face;
}

describe('Pitched roof exterior rendering', () => {
  afterEach(cleanup);

  it.each(['roof-gable', 'roof-hip'])('%s paints the roof over overlapping internal ceilings', name => {
    const scene = load(name), original = JSON.stringify(scene);
    const { container } = render(<BuildingIsometricDrawing scene={scene} label={name} />);
    const paths = renderedFaces(container);
    const ownerById = new Map(scene.objects.map(face => [face.id, face]));
    let overlappingCeilingSamples = 0;
    for (const path of paths.filter(path => roof(ownerById.get(path.getAttribute('data-owner-object-id')!)!))) {
      const owner = ownerById.get(path.getAttribute('data-owner-object-id')!)!;
      // Roof exports are triangles, so each centroid is strictly inside its face.
      const worldSample = average(owner.vertices.map(projection));
      const pixelSample = average(svgRings(path)[0]);
      if (scene.objects.some(face => face.boundary === 'Surface' && inside(worldSample, projectedRings(face)))) overlappingCeilingSamples++;
      const coveringPaths = paths.filter(candidate => inside(pixelSample, svgRings(candidate)));
      const nearest = nearestFace(scene, worldSample);
      expect(nearest, `owner roof sample ${owner.id}`).toBeDefined();
      expect(roof(nearest!)).toBe(true);
      expect(coveringPaths.at(-1)?.getAttribute('data-owner-object-id'), `visible face at roof sample ${owner.id}`).toBe(nearest!.id);
    }
    // This is the reported failure: slab/ceiling polygons share screen pixels
    // with the roof and used to be painted over it in the SVG painter order.
    expect(overlappingCeilingSamples).toBeGreaterThan(0);
    expect(JSON.stringify(scene)).toBe(original);
  });

  it.each(['roof-gable', 'roof-hip'])('%s retains all exterior roof planes and removes internal/back faces', name => {
    const scene = load(name);
    const { container } = render(<BuildingIsometricDrawing scene={scene} label={name} compact />);
    const ids = new Set(renderedFaces(container).map(path => path.getAttribute('data-owner-object-id')));
    const roofs = scene.objects.filter(roof);
    expect(roofs.length).toBeGreaterThan(1);
    for (const face of roofs) expect(ids.has(face.id), `exterior roof ${face.id}`).toBe(true);
    const hidden = scene.objects.filter(face => face.boundary === 'Surface' || face.normal!.reduce((sum, value) => sum + value, 0) <= 0);
    expect(hidden.length).toBeGreaterThan(0);
    for (const face of hidden) expect(ids.has(face.id), `internal or back face ${face.id}`).toBe(false);
  });

  it.each(['roof-gable', 'roof-hip'])('%s outlines ridges and eaves without triangulation seams', name => {
    const scene = load(name);
    const { container } = render(<BuildingIsometricDrawing scene={scene} label={name} />);
    const key = (a: readonly number[], b: readonly number[]) => [a, b].map(point => point.map(value => value.toFixed(3)).join(',')).sort().join('|');
    const outlines = new Set([...container.querySelectorAll('.nb-building-roof-outline')].flatMap(path =>
      [...(path.getAttribute('d') ?? '').matchAll(/M(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?) L(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/g)]
        .map(match => key([Number(match[1]), Number(match[2])], [Number(match[3]), Number(match[4])]))));
    const edges = new Map<string, { face: OwnerFace; screen: string }[]>();
    for (const face of scene.objects.filter(roof)) {
      const fill = renderedFaces(container).find(path => path.getAttribute('data-owner-object-id') === face.id)!;
      const pixels = svgRings(fill)[0];
      face.vertices.forEach((a, index) => {
        const next = (index + 1) % face.vertices.length;
        const worldKey = key(a, face.vertices[next]);
        edges.set(worldKey, [...(edges.get(worldKey) ?? []), { face, screen: key(pixels[index], pixels[next]) }]);
      });
    }
    let seams = 0, ridges = 0, eaves = 0;
    for (const adjacent of edges.values()) {
      const coplanar = adjacent.length === 2 && adjacent[0].face.normal!.every((value, index) => Math.abs(value - adjacent[1].face.normal![index]) < 1e-7);
      if (coplanar) {
        seams++;
        expect(outlines.has(adjacent[0].screen), `coplanar tessellation edge ${adjacent[0].face.id}`).toBe(false);
      } else {
        if (adjacent.length > 1) ridges++; else eaves++;
        for (const edge of adjacent) expect(outlines.has(edge.screen), `roof silhouette/ridge ${edge.face.id}`).toBe(true);
      }
    }
    expect(seams).toBeGreaterThan(0);
    expect(ridges).toBeGreaterThan(0);
    expect(eaves).toBeGreaterThan(0);
  });

  it('orders overlapping roof planes from the camera rather than reversing their heights', () => {
    const face = (id: string, z: number, kind: OwnerFace['kind'] = 'surface'): OwnerFace => ({
      id, name: id, kind, vertices: [[0, 0, z], [20, 0, z], [20, 20, z], [0, 20, z]], holes: [], normal: [0, 0, 1], boundary: 'Outdoors', metadata: { surface_type: 'Roof' },
    });
    const scene: Scene = { schema: 'epsm.scene/1', units: 'm', up_axis: 'Z', objects: [face('near-roof', 8), face('far-roof', 4), face('illustrative-slab', 10, 'slab_visual')], report: {}, diagnostics: {}, internal_mass: {}, preparation: null };
    const { container } = render(<BuildingIsometricDrawing scene={scene} label="Overlapping parts" />);
    const paths = renderedFaces(container);
    const front = paths.find(path => path.getAttribute('data-owner-object-id') === 'near-roof')!;
    const sample = average(svgRings(front)[0]);
    const covering = paths.filter(path => inside(sample, svgRings(path)));
    expect(covering).toHaveLength(2);
    expect(nearestFace(scene, [0, 2])?.id).toBe('near-roof');
    expect(covering.at(-1)).toHaveAttribute('data-owner-object-id', 'near-roof');
    expect(paths.some(path => path.getAttribute('data-owner-object-id') === 'illustrative-slab')).toBe(false);
  });

  it('keeps the courtyard roof void and both multipart roof heights', () => {
    const courtyard = load('courtyard'), multipart = load('multipart');
    const originals = [courtyard, multipart].map(scene => JSON.stringify(scene));
    const { container, rerender } = render(<BuildingIsometricDrawing scene={courtyard} label="Courtyard" />);
    const courtyardIds = new Set(renderedFaces(container).map(path => path.getAttribute('data-owner-object-id')));
    const courtyardRoofs = courtyard.objects.filter(roof);
    expect(courtyardRoofs.every(face => courtyardIds.has(face.id))).toBe(true);
    // The owner tiles this flat roof around its central hole; no tile covers it.
    expect(scenePlanPolygons(courtyard).some(part => inside([10, 6], part.rings))).toBe(false);
    rerender(<BuildingIsometricDrawing scene={multipart} label="Multipart" />);
    const multipartIds = new Set(renderedFaces(container).map(path => path.getAttribute('data-owner-object-id')));
    const multipartRoofs = multipart.objects.filter(roof);
    expect(multipartRoofs.every(face => multipartIds.has(face.id))).toBe(true);
    expect(new Set(multipartRoofs.map(face => face.vertices[0][2])).size).toBe(2);
    expect([courtyard, multipart].map(scene => JSON.stringify(scene))).toEqual(originals);
  });
});
