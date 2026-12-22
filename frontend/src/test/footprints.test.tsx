// @vitest-environment jsdom
// SPDX-License-Identifier: MIT
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { FootprintCheck } from '../components/FootprintCheck';
import { draftBuilding } from '../components/spatial';
import { StudioError } from '../data/errors';
import { createFootprintClient, type CheckedFootprint, type FootprintClient, type FootprintInput } from '../data/footprints';
import type { Building } from '../domain/types';

afterEach(cleanup);

const house = (): Building => ({ ...draftBuilding('House', [[0, 0], [20, 0], [20, 12], [0, 12]], 'local', 9, 3), id: 'b1' });
const checked: CheckedFootprint = { footprintAreaM2: 240, perimeterM: 64, floorAreaM2: 720, volumeM3: 2160, heightM: 9, coreVersion: '0.10.0' };

function fake(answer: (input: FootprintInput) => Promise<CheckedFootprint>) {
  const inputs: FootprintInput[] = [];
  const client: FootprintClient = { check: input => { inputs.push(input); return answer(input); } };
  return { client, inputs };
}

describe('footprints students draw', () => {
  it('go to the Studio server with storeys and storey height', async () => {
    const calls: { url: string; body?: string }[] = [];
    const fetch = (async (url: string, init: RequestInit = {}) => {
      calls.push({ url, body: init.body as string | undefined });
      if (url === '/api/csrf') return new Response(JSON.stringify({ csrfToken: 'tok' }));
      return new Response(JSON.stringify(checked));
    }) as typeof globalThis.fetch;
    const result = await createFootprintClient({ fetch }).check({ exterior: [[0, 0], [1, 0], [1, 1]], storeys: 2, storeyHeightM: 3 });
    expect(result).toEqual(checked);
    expect(JSON.parse(calls.find(call => call.url === '/api/footprints/check')!.body!)).toEqual({ holes: [], exterior: [[0, 0], [1, 0], [1, 1]], storeys: 2, storeyHeightM: 3 });
  });

  it('show what EPSM Core makes of the outline', async () => {
    const { client, inputs } = fake(async () => checked);
    render(<FootprintCheck building={house()} client={client} />);
    expect(await screen.findByText('720 m²')).toBeTruthy();
    expect(screen.getByRole('heading').textContent).toBe('Checked by EPSM Core 0.10.0');
    expect(inputs).toEqual([{ exterior: [[0, 0], [20, 0], [20, 12], [0, 12]], holes: [], storeys: 3, storeyHeightM: 3 }]);
  });

  it('show Core\'s own message when it refuses the outline', async () => {
    const { client } = fake(async () => { throw new StudioError('INVALID_INPUT', 'Footprint must be a valid polygon with nonintersecting rings'); });
    render(<FootprintCheck building={house()} client={client} />);
    expect((await screen.findByRole('alert')).textContent).toBe("EPSM Core can't use this footprint: Footprint must be a valid polygon with nonintersecting rings");
  });

  it('wait for storeys and height, and say when there is no server', () => {
    const { client, inputs } = fake(async () => checked);
    const unsized = house();
    render(<FootprintCheck building={{ ...unsized, fields: { ...unsized.fields, storeys: { ...unsized.fields.storeys, value: null } } }} client={client} />);
    expect(screen.getByText(/Add the building's height and number of storeys/)).toBeTruthy();
    expect(inputs).toEqual([]);
    cleanup();
    render(<FootprintCheck building={house()} client={null} />);
    expect(screen.getByText(/only checks that the outline is a simple polygon/)).toBeTruthy();
  });
});
