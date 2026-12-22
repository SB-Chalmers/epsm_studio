// SPDX-License-Identifier: MIT
/**
 * Footprints students draw, checked by EPSM Core on the Studio server
 * (backend `footprints` app). Core reads the outline and extrudes it the way
 * Workflows does for a drawn building, so an outline it accepts is one a
 * study can run. The browser demo has no server: there `footprintClient` is
 * null and the Buildings page says so.
 */
import { createHttp } from './httpClient';
import type { Point } from '../domain/types';

export interface FootprintInput {
  /** Outline in local metres, north up. */
  exterior: Point[];
  holes?: Point[][];
  storeys: number;
  storeyHeightM: number;
  /** A pitched roof as epsm_workflows reads it (`shape`, `pitch_deg`, `direction_deg`); none means flat. */
  roof?: Record<string, string | number>;
}

/** EPSM Core's figures for the extruded building. */
export interface CheckedFootprint {
  footprintAreaM2: number;
  perimeterM: number;
  floorAreaM2: number;
  volumeM3: number;
  heightM: number;
  /** Area of the roof surfaces Core generates, and the height of their highest point. */
  roofAreaM2?: number | null;
  ridgeHeightM?: number | null;
  coreVersion: string;
}

export interface FootprintClient {
  check(input: FootprintInput): Promise<CheckedFootprint>;
}

export function createFootprintClient(options: Parameters<typeof createHttp>[0] = {}): FootprintClient {
  const call = createHttp(options);
  return { check: input => call<CheckedFootprint>('POST', '/footprints/check', { holes: [], ...input }) };
}

/** Server builds set VITE_STUDIO_API=server (see `serverMode` in client.ts). */
export const footprintClient: FootprintClient | null = import.meta.env.VITE_STUDIO_API === 'server' ? createFootprintClient() : null;

export const FOOTPRINT_CHECK_UNAVAILABLE = 'EPSM Core checks footprints on the Studio server. This browser demo only checks that the outline is a simple polygon.';
