// SPDX-License-Identifier: MIT
/**
 * A sketch of a pitched roof for the 3D preview. It draws the roof the user
 * chose (shape, pitch, direction) over the footprint's oriented bounds: one
 * plane for mono-pitch, two for gable and four for hip, cut to the outline.
 * This is a picture for students, not Core's roof: EPSM Core builds the real
 * roof (and its wings on L, U or courtyard plans) when a study runs.
 */
import earcut from 'earcut';
import type { Point, RoofChoice } from '../domain/types';
import { ROOFS } from '../domain/buildingShapes';

export type Vec3 = [number, number, number];
export interface RoofSketch {
  /** Planar roof pieces, each a convex polygon wound upwards. */
  faces: Vec3[][];
  /** Height of the roof surface over a point of the footprint, in metres. */
  heightAt: (point: Point) => number;
  /** Points along an outline edge where the roof surface bends (start and end included). */
  breaks: (a: Point, b: Point) => Point[];
}

interface Region { polygon: Point[]; height: (s: number, t: number) => number }

const EPS = 1e-9;
const cross = (o: Point, a: Point, b: Point) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
const area = (ring: Point[]) => ring.reduce((sum, p, i) => { const q = ring[(i + 1) % ring.length]; return sum + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;

/** Sutherland–Hodgman: the part of `subject` inside the convex, counter-clockwise `clip`. */
export function clipConvex(subject: Point[], clip: Point[]): Point[] {
  let output = subject;
  for (let i = 0; i < clip.length && output.length; i++) {
    const a = clip[i], b = clip[(i + 1) % clip.length], input = output;
    output = [];
    for (let j = 0; j < input.length; j++) {
      const p = input[j], q = input[(j + 1) % input.length];
      const pIn = cross(a, b, p) >= -EPS, qIn = cross(a, b, q) >= -EPS;
      if (pIn) output.push(p);
      if (pIn !== qIn) {
        const dp = cross(a, b, p), dq = cross(a, b, q), k = dp / (dp - dq);
        output.push([p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]);
      }
    }
  }
  return output;
}

/** The azimuth of the outline's longest edge, clockwise from north, in [0, 180). */
export function longestSideAzimuth(ring: Point[]): number {
  let best = 0, length = -1;
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy);
    if (l > length + EPS) { length = l; best = Math.atan2(dx, dy) * 180 / Math.PI; }
  });
  return ((best % 180) + 180) % 180;
}

/**
 * The roof sketch over a footprint in local metres (x east, y north), with its
 * eaves at `eave` metres, or null for a flat roof.
 */
export function roofSketch(exterior: Point[], holes: Point[][], eave: number, roof: RoofChoice | undefined): RoofSketch | null {
  if (!roof || roof.shape === 'flat' || exterior.length < 3) return null;
  const descriptor = ROOFS.find(item => item.id === roof.shape);
  const pitch = roof.pitchDeg ?? descriptor?.pitchDefault ?? 30;
  if (!(pitch > 0 && pitch < 80)) return null;
  const longest = longestSideAzimuth(exterior);
  // Ridge (gable, hip) along the longest side; a mono-pitch slope rises across it.
  // Core takes no direction for hip roofs.
  const azimuth = roof.shape === 'hip' ? longest : roof.directionDeg ?? (roof.shape === 'mono_pitch' ? longest + 90 : longest);
  return sketchAlong(exterior, holes, eave, roof.shape, Math.tan(pitch * Math.PI / 180), azimuth);
}

function sketchAlong(exterior: Point[], holes: Point[][], eave: number, shape: 'mono_pitch' | 'gable' | 'hip', k: number, azimuth: number): RoofSketch {
  const radians = azimuth * Math.PI / 180;
  // s runs along the azimuth, t to its left: a right-handed frame, so windings carry over.
  const r: Point = [Math.sin(radians), Math.cos(radians)], n: Point = [-Math.cos(radians), Math.sin(radians)];
  const toFrame = (p: Point): Point => [p[0] * r[0] + p[1] * r[1], p[0] * n[0] + p[1] * n[1]];
  const toWorld = (q: Point): Point => [q[0] * r[0] + q[1] * n[0], q[0] * r[1] + q[1] * n[1]];
  const framed = exterior.map(toFrame);
  const s0 = Math.min(...framed.map(p => p[0])), s1 = Math.max(...framed.map(p => p[0]));
  const t0 = Math.min(...framed.map(p => p[1])), t1 = Math.max(...framed.map(p => p[1]));
  const pad = 1e-6, box = (a: number, b: number, c: number, d: number): Point[] => [[a, c], [b, c], [b, d], [a, d]];
  let regions: Region[];
  if (shape === 'hip' && s1 - s0 < t1 - t0 - EPS) return sketchAlong(exterior, holes, eave, shape, k, azimuth + 90);
  if (shape === 'mono_pitch') {
    regions = [{ polygon: box(s0 - pad, s1 + pad, t0 - pad, t1 + pad), height: s => eave + k * (s - s0) }];
  } else if (shape === 'gable') {
    const tm = (t0 + t1) / 2, half = (t1 - t0) / 2;
    regions = [
      { polygon: box(s0 - pad, s1 + pad, t0 - pad, tm), height: (_s, t) => eave + k * (half - (tm - t)) },
      { polygon: box(s0 - pad, s1 + pad, tm, t1 + pad), height: (_s, t) => eave + k * (half - (t - tm)) },
    ];
  } else {
    // Hip on the oriented bounds: four planes meeting at the ridge (or a point).
    // The frame puts the longer side along s, so the ridge runs along s.
    const sm = (s0 + s1) / 2, tm = (t0 + t1) / 2, run = (s1 - s0) / 2 - (t1 - t0) / 2;
    const p: Point = [sm - run, tm], q: Point = [sm + run, tm];
    const S0 = s0 - pad, S1 = s1 + pad, T0 = t0 - pad, T1 = t1 + pad;
    const hips: Region[] = [
      { polygon: [[S0, T0], [S1, T0], q, p], height: (_s, t) => eave + k * (t - t0) },
      { polygon: [[S1, T0], [S1, T1], q], height: s => eave + k * (s1 - s) },
      { polygon: [[S1, T1], [S0, T1], p, q], height: (_s, t) => eave + k * (t1 - t) },
      { polygon: [[S0, T1], [S0, T0], p], height: s => eave + k * (s - s0) },
    ];
    regions = hips.map(region => ({ ...region, polygon: dedupe(region.polygon) }));
  }
  const heightAt = (point: Point) => {
    const [s, t] = toFrame(point);
    if (shape === 'mono_pitch') return regions[0].height(s, t);
    return Math.min(...regions.map(region => region.height(s, t)));
  };
  // Triangulate the footprint (with courtyards) and cut each triangle by the roof planes.
  const rings = [exterior, ...holes];
  const flat = rings.flatMap(ring => ring.flatMap(p => [p[0], p[1]]));
  const starts: number[] = [];
  rings.slice(1).reduce((offset, ring) => { starts.push(offset); return offset + ring.length; }, exterior.length);
  const indices = earcut(flat, starts, 2), points = rings.flat();
  const faces: Vec3[][] = [];
  for (let i = 0; i < indices.length; i += 3) {
    let triangle = [points[indices[i]], points[indices[i + 1]], points[indices[i + 2]]].map(toFrame);
    if (area(triangle) < 0) triangle = triangle.reverse();
    for (const region of regions) {
      const piece = clipConvex(triangle, region.polygon);
      if (piece.length < 3 || Math.abs(area(piece)) < 1e-6) continue;
      faces.push(piece.map(q => { const w = toWorld(q); return [w[0], w[1], region.height(q[0], q[1])]; }));
    }
  }
  const boundaries = regions.flatMap(region => region.polygon.map((p, i) => [p, region.polygon[(i + 1) % region.polygon.length]] as const));
  const breaks = (a: Point, b: Point): Point[] => {
    const fa = toFrame(a), fb = toFrame(b), cuts = [0, 1];
    for (const [p, q] of boundaries) {
      const d = (fb[0] - fa[0]) * (q[1] - p[1]) - (fb[1] - fa[1]) * (q[0] - p[0]);
      if (Math.abs(d) < EPS) continue;
      const u = ((p[0] - fa[0]) * (q[1] - p[1]) - (p[1] - fa[1]) * (q[0] - p[0])) / d;
      const v = ((p[0] - fa[0]) * (fb[1] - fa[1]) - (p[1] - fa[1]) * (fb[0] - fa[0])) / d;
      if (u > EPS && u < 1 - EPS && v >= -EPS && v <= 1 + EPS) cuts.push(u);
    }
    return [...new Set(cuts.map(u => Math.round(u * 1e9) / 1e9))].sort((x, y) => x - y).map(u => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]);
  };
  return { faces, heightAt, breaks };
}

function dedupe(ring: Point[]): Point[] {
  return ring.filter((p, i) => { const q = ring[(i + 1) % ring.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-9; });
}
