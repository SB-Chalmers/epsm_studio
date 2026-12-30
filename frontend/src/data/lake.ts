// SPDX-License-Identifier: MIT
/**
 * Real buildings from the EPSM data lake, through the Studio server
 * (backend/lake/api.py). The server sends a few plain facts per building; this
 * module turns them into project buildings and marks what the lake doesn't know
 * as missing, for the student to fill in.
 */
import type { Building, EvidenceValue, Point, PropertyKey } from '../domain/types';

export interface LakeBuilding {
  id: string;
  footprint: Point[];
  holes: Point[][];
  /** Wall height in metres: the average over the building's measured parts. */
  heightM: number | null;
  heightParts: number;
  year: number | null;
  /** epsm_db's building type. */
  type: string;
}

/** West, south, east, north in degrees. */
export type Box = [number, number, number, number];

/** The building uses Studio can simulate; the rest are left for the student to choose. */
const USES = ['single_family', 'multi_family', 'office', 'school'];
const OTHER_USES: Record<string, string> = {
  industrial: 'an industrial building',
  complementary: 'a garage, shed or other small building',
  other: 'another kind of building',
};
const REGISTER = 'Building register, from the EPSM data lake';
const STOREY_HEIGHT_M = 3;

/** Garages, sheds and the like: they cast shade, but nobody studies them. */
export const isMinorBuilding = (building: LakeBuilding) => building.type === 'complementary';

export function boxAround(...rings: (Point[] | null | undefined)[]): Box | null {
  const points = rings.flatMap(ring => ring ?? []);
  if (!points.length) return null;
  const x = points.map(point => point[0]), y = points.map(point => point[1]);
  return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)];
}

export function projectBuilding(found: LakeBuilding, name: string): Building {
  const missing = (source: string): EvidenceValue => ({ value: null, origin: 'missing', source });
  const known = (value: string | number, source: string): EvidenceValue => ({ value, origin: 'source', source });
  const choose = missing('Not in the data lake: choose it here');
  const height = found.heightM;
  const fields: Record<PropertyKey, EvidenceValue> = {
    year: found.year === null ? missing('The building register has no year for this building') : known(found.year, REGISTER),
    function: USES.includes(found.type) ? known(found.type, REGISTER)
      : missing(OTHER_USES[found.type] ? `The building register says this is ${OTHER_USES[found.type]}: choose the closest use` : 'The building register does not say what this building is used for'),
    height: height === null ? missing('No measured height for this building')
      : known(height, found.heightParts > 1 ? `Laser-measured, from the EPSM data lake: average of ${found.heightParts} building parts` : 'Laser-measured, from the EPSM data lake'),
    storeys: height === null ? missing('Needs a height') : { value: Math.max(1, Math.round(height / STOREY_HEIGHT_M)), origin: 'catalogue', source: `Estimated from the height, at ${STOREY_HEIGHT_M} m a storey. Check it.` },
    area: missing('Not in the data lake: fill it in here'),
    archetype: { ...choose }, fabric: { ...choose }, wall: { ...choose }, roof: { ...choose }, floor: { ...choose }, windows: { ...choose }, heating: { ...choose }, ventilation: { ...choose }, operation: { ...choose },
  };
  const id = `lake-${found.id}`;
  return {
    id, name, footprint: found.footprint, ...(found.holes.length ? { holes: found.holes } : {}), coordinateSpace: 'geographic', included: true, fields,
    components: [{ id: `${id}-main`, name: 'Main volume', footprint: found.footprint, height }],
    epc: { status: 'missing', label: 'Studio does not show energy certificates from the data lake.', observedEnergy: null },
  };
}

/** Values of the made-up example buildings, including those saved before they were called that. */
export const isMadeUp = (source: string) => /^made-up example|\bfixture\b|\bdemo\b/i.test(source);
