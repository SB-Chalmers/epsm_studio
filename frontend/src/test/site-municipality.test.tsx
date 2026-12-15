// @vitest-environment jsdom
// SPDX-License-Identifier: MIT
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import municipalities from '../data/municipalities.json';
import type { Project } from '../domain/types';

const calls = vi.hoisted(() => [] as unknown[][]);
vi.mock('../data/client', () => ({ studioClient: { updateProject: async (...args: unknown[]) => { calls.push(args); return {}; } } }));
const { SiteMunicipality } = await import('../components/SiteMunicipality');

afterEach(cleanup);

describe('the site municipality', () => {
  it('lists every municipality Boverket gives an Fgeo for, by name', () => {
    expect(municipalities.municipalities).toHaveLength(290);
    expect(municipalities.municipalities.find(item => item.code === '1480')?.name).toBe('Göteborg');
  });

  it('is saved on the project', async () => {
    const saved = vi.fn(async () => undefined);
    render(<SiteMunicipality project={{ id: 'p1', revision: 3, municipalityCode: '' } as Project} onSaved={saved} />);
    await userEvent.setup().selectOptions(screen.getByRole('combobox', { name: /Municipality/ }), '1480');
    await waitFor(() => expect(saved).toHaveBeenCalled());
    expect(calls).toEqual([['p1', { municipalityCode: '1480' }, 3]]);
  });
});
