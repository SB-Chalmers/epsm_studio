// SPDX-License-Identifier: MIT
import { describe, expect, it } from 'vitest';
import { demoBuilding } from '../data/fixtures';
import { createHttpStudioClient } from '../data/httpClient';
import { boxAround, isMadeUp, projectBuilding, type LakeBuilding } from '../data/lake';

const home: LakeBuilding = { id: 'a', footprint: [[11.96, 57.69], [11.97, 57.69], [11.97, 57.7]], holes: [], heightM: 9.1, heightParts: 2, year: 1965, type: 'multi_family' };

describe('buildings from the data lake', () => {
  it('keeps what the lake knows and marks the rest as missing', () => {
    const building = projectBuilding(home, 'Building 1');
    expect(building).toMatchObject({ id: 'lake-a', name: 'Building 1', coordinateSpace: 'geographic', included: true });
    expect(building.fields.year).toMatchObject({ value: 1965, origin: 'source' });
    expect(building.fields.height).toMatchObject({ value: 9.1, origin: 'source' });
    expect(building.fields.height.source).toContain('2 building parts');
    // The storeys are Studio's estimate, not a record.
    expect(building.fields.storeys).toMatchObject({ value: 3, origin: 'catalogue' });
    expect(building.fields.heating).toMatchObject({ value: null, origin: 'missing' });
    expect(building.components).toHaveLength(1);
    expect(building.components[0].height).toBe(9.1);
  });

  it('never guesses a year, a height or a use', () => {
    const building = projectBuilding({ ...home, year: null, heightM: null, heightParts: 0, type: 'industrial' }, 'Building 1');
    for (const key of ['year', 'height', 'storeys', 'function'] as const) expect(building.fields[key]).toMatchObject({ value: null, origin: 'missing' });
    expect(building.fields.function.source).toContain('industrial');
  });

  it('draws one box around the areas on the map', () => {
    expect(boxAround([[1, 5], [3, 4]], null, [[2, 9]])).toEqual([1, 4, 3, 9]);
    expect(boxAround(null)).toBeNull();
  });

  it('knows the made-up examples from records, also in projects saved earlier', () => {
    expect(isMadeUp(demoBuilding(0).fields.year.source)).toBe(true);
    expect(isMadeUp('epsm_db register fixture')).toBe(true);
    expect(isMadeUp(projectBuilding(home, 'x').fields.year.source)).toBe(false);
  });

  it('asks the server for a box in degrees', async () => {
    const asked: string[] = [];
    const fetch = (async (url: string) => { asked.push(url); return new Response(JSON.stringify(url.endsWith('source') ? { available: true } : { revision: 1, buildings: [home] })); }) as typeof globalThis.fetch;
    const client = createHttpStudioClient({ fetch });
    expect(await client.hasBuildingData()).toBe(true);
    expect(await client.findBuildings!([11, 57, 11.1, 57.1])).toEqual([home]);
    expect(asked.at(-1)).toBe('/api/buildings?west=11&south=57&east=11.1&north=57.1');
  });
});
