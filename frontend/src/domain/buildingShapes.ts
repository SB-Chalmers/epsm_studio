// SPDX-License-Identifier: MIT
/**
 * Predefined building footprints and roof shapes for drawn buildings.
 *
 * The footprints follow EPSM Core's footprint factories (`Footprint.rectangle`,
 * `l_shape`, `u_shape`, `t_shape`, `courtyard`) with the same dimensions, and
 * are centred on the origin in local metres, north up. The roof choices are
 * Core's `RoofSpec` shapes. Studio only draws the outline: EPSM Core checks it
 * (Buildings page) and builds the model when a study runs.
 */
import type { Point, RoofChoice, RoofShape } from './types';
import { containsPolygon, polygonError } from './geometry';

export type ShapeId = 'rectangle' | 'l-shape' | 'u-shape' | 't-shape' | 'h-shape' | 'courtyard';

export interface ShapeField { key: string; label: string; default: number }
export interface ShapeDescriptor { id: ShapeId; label: string; description: string; fields: ShapeField[] }
export interface ShapeOutline { exterior: Point[]; holes: Point[][] }

const length: ShapeField = { key: 'length', label: 'Length, west to east (m)', default: 30 };
const width: ShapeField = { key: 'width', label: 'Width, south to north (m)', default: 20 };

export const SHAPES: ShapeDescriptor[] = [
  { id: 'rectangle', label: 'Rectangle', description: 'A simple block.', fields: [{ ...length, default: 24 }, { ...width, default: 12 }] },
  { id: 'l-shape', label: 'L-shape', description: 'A corner block: one corner is cut away.', fields: [length, width, { key: 'cutLength', label: 'Cut-out length (m)', default: 18 }, { key: 'cutWidth', label: 'Cut-out width (m)', default: 10 }] },
  { id: 'u-shape', label: 'U-shape', description: 'Two wings and a base, open to the north.', fields: [length, width, { key: 'notchLength', label: 'Opening width (m)', default: 14 }, { key: 'notchDepth', label: 'Opening depth (m)', default: 10 }] },
  { id: 't-shape', label: 'T-shape', description: 'A crossbar to the north on a stem.', fields: [length, width, { key: 'stemWidth', label: 'Stem width (m)', default: 10 }, { key: 'crossbarDepth', label: 'Crossbar depth (m)', default: 10 }] },
  { id: 'h-shape', label: 'H-shape', description: 'Two wings joined by a middle block.', fields: [length, width, { key: 'wingWidth', label: 'Wing width (m)', default: 10 }, { key: 'bridgeDepth', label: 'Middle block depth (m)', default: 8 }] },
  { id: 'courtyard', label: 'Courtyard', description: 'A closed block around an open yard.', fields: [{ ...length, default: 40 }, { ...width, default: 30 }, { key: 'yardLength', label: 'Yard length (m)', default: 24 }, { key: 'yardWidth', label: 'Yard width (m)', default: 14 }] },
];

export const shapeDefaults = (id: ShapeId): Record<string, number> =>
  Object.fromEntries(SHAPES.find(shape => shape.id === id)!.fields.map(field => [field.key, field.default]));

/** Sections narrower than this are refused, as in Core's factories. */
const MIN_SECTION_M = 1;

/** Why the dimensions don't make this shape, in plain words, or null when they do. */
export function shapeError(id: ShapeId, d: Record<string, number>): string | null {
  const descriptor = SHAPES.find(shape => shape.id === id);
  if (!descriptor) return 'Unknown shape.';
  for (const field of descriptor.fields) {
    const value = d[field.key];
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return `Enter a positive ${field.label.replace(/ \(m\)$/, '').toLowerCase()}.`;
  }
  const check = (rest: number, words: string) => rest < MIN_SECTION_M ? `The ${words} would be thinner than ${MIN_SECTION_M} m. Make the building bigger or the cut smaller.` : null;
  switch (id) {
    case 'rectangle': return null;
    case 'l-shape': return check(d.length - d.cutLength, 'north wing') ?? check(d.width - d.cutWidth, 'south wing');
    case 'u-shape': return check((d.length - d.notchLength) / 2, 'side wings') ?? check(d.width - d.notchDepth, 'base');
    case 't-shape': return check((d.length - d.stemWidth) / 2, 'crossbar ends') ?? check(d.width - d.crossbarDepth, 'stem');
    case 'h-shape': return check(d.length - 2 * d.wingWidth, 'middle block') ?? check((d.width - d.bridgeDepth) / 2, 'gaps between the wings');
    case 'courtyard': return check((d.length - d.yardLength) / 2, 'east and west sides') ?? check((d.width - d.yardWidth) / 2, 'north and south sides');
  }
}

const centred = (ring: Point[], l: number, w: number): Point[] => ring.map(([x, y]) => [x - l / 2, y - w / 2]);

/** The outline of a shape in local metres, centred on the origin, or null when the dimensions don't fit. */
export function shapeOutline(id: ShapeId, d: Record<string, number>): ShapeOutline | null {
  if (shapeError(id, d)) return null;
  const { length: l, width: w } = d;
  let exterior: Point[];
  let holes: Point[][] = [];
  switch (id) {
    case 'rectangle': exterior = [[0, 0], [l, 0], [l, w], [0, w]]; break;
    // Core: the cut-out is the north-east corner, leaving wings along the west and south.
    case 'l-shape': exterior = [[0, 0], [l, 0], [l, w - d.cutWidth], [l - d.cutLength, w - d.cutWidth], [l - d.cutLength, w], [0, w]]; break;
    case 'u-shape': {
      const a = (l - d.notchLength) / 2, b = (l + d.notchLength) / 2, base = w - d.notchDepth;
      exterior = [[0, 0], [l, 0], [l, w], [b, w], [b, base], [a, base], [a, w], [0, w]]; break;
    }
    case 't-shape': {
      const a = (l - d.stemWidth) / 2, b = (l + d.stemWidth) / 2, neck = w - d.crossbarDepth;
      exterior = [[a, 0], [b, 0], [b, neck], [l, neck], [l, w], [0, w], [0, neck], [a, neck]]; break;
    }
    case 'h-shape': {
      const lower = (w - d.bridgeDepth) / 2, upper = (w + d.bridgeDepth) / 2, a = d.wingWidth, b = l - d.wingWidth;
      exterior = [[0, 0], [a, 0], [a, lower], [b, lower], [b, 0], [l, 0], [l, w], [b, w], [b, upper], [a, upper], [a, w], [0, w]]; break;
    }
    case 'courtyard': {
      const x0 = (l - d.yardLength) / 2, x1 = (l + d.yardLength) / 2, y0 = (w - d.yardWidth) / 2, y1 = (w + d.yardWidth) / 2;
      exterior = [[0, 0], [l, 0], [l, w], [0, w]];
      holes = [[[x0, y0], [x0, y1], [x1, y1], [x1, y0]]]; break;
    }
  }
  return { exterior: centred(exterior, l, w), holes: holes.map(hole => centred(hole, l, w)) };
}

/** Why a courtyard (hole) can't be used with this outline, or null when every hole fits. */
export function holesError(exterior: Point[], holes: Point[][]): string | null {
  for (const hole of holes) {
    const own = polygonError(hole);
    if (own) return `Courtyard: ${own}`;
    if (!containsPolygon(exterior, hole)) return 'The courtyard must lie inside the outline.';
  }
  return null;
}

export interface RoofDescriptor { id: RoofShape; label: string; description: string; pitchDefault: number | null; direction: boolean }

/** Core's roof shapes. Pitched roofs sit on an unheated cold attic above the heated storeys. */
export const ROOFS: RoofDescriptor[] = [
  { id: 'flat', label: 'Flat', description: 'A flat roof on the top storey.', pitchDefault: null, direction: false },
  { id: 'mono_pitch', label: 'Mono-pitch', description: 'One sloping roof plane.', pitchDefault: 15, direction: true },
  { id: 'gable', label: 'Gable', description: 'Two slopes meeting at a ridge.', pitchDefault: 30, direction: true },
  { id: 'hip', label: 'Hip', description: 'Slopes on every side.', pitchDefault: 25, direction: false },
];

export const roofLabel = (roof: RoofChoice | undefined): string => {
  const shape = roof?.shape ?? 'flat';
  const label = ROOFS.find(item => item.id === shape)?.label ?? shape;
  return shape === 'flat' || roof?.pitchDeg == null ? label : `${label}, ${roof.pitchDeg}°`;
};

/** Why the roof can't be used, in plain words, or null when it can. */
export function roofError(roof: RoofChoice | undefined): string | null {
  if (!roof || roof.shape === 'flat') return null;
  if (!ROOFS.some(item => item.id === roof.shape)) return 'Choose a roof shape.';
  if (roof.pitchDeg != null && !(Number.isFinite(roof.pitchDeg) && roof.pitchDeg > 0 && roof.pitchDeg < 80)) return 'The roof pitch must be more than 0 and less than 80 degrees.';
  if (roof.directionDeg != null && !(Number.isFinite(roof.directionDeg) && roof.directionDeg >= 0 && roof.directionDeg < 360)) return 'The roof direction must be from 0 to 359 degrees.';
  return null;
}

/** A roof choice with the shape's default pitch, keeping a pitch or direction the user set. */
export function withRoofShape(previous: RoofChoice | undefined, shape: RoofShape): RoofChoice {
  const descriptor = ROOFS.find(item => item.id === shape)!;
  if (shape === 'flat') return { shape };
  return {
    shape,
    pitchDeg: previous && previous.shape !== 'flat' && previous.pitchDeg != null ? previous.pitchDeg : descriptor.pitchDefault,
    directionDeg: descriptor.direction ? previous?.directionDeg ?? null : null,
  };
}

/** The roof as epsm_workflows reads it in a drawn subject's `geometry.roof`, or null for a flat roof. */
export function workflowRoof(roof: RoofChoice | undefined): Record<string, string | number> | null {
  if (!roof || roof.shape === 'flat') return null;
  const result: Record<string, string | number> = { shape: roof.shape };
  if (roof.pitchDeg != null) result.pitch_deg = roof.pitchDeg;
  if (roof.directionDeg != null && ROOFS.find(item => item.id === roof.shape)?.direction) result.direction_deg = roof.directionDeg;
  return result;
}
