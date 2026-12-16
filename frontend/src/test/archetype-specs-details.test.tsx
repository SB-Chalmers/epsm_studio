// @vitest-environment jsdom
// SPDX-License-Identifier: MIT
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ArchetypeSpecsDetails } from '../components/ArchetypeSpecsDetails';
import type { ArchetypeBuildingSpecs } from '../domain/archetypeSpecs';

afterEach(cleanup);
describe('archetype specification inspection', () => {
  it('distinguishes missing sections from supplied values without implying simulation readiness', () => {
    render(<ArchetypeSpecsDetails />);
    expect(screen.getAllByText('Not supplied')).toHaveLength(3);
    expect(screen.getByText(/0\/3 sections supplied/)).toBeVisible();
    expect(screen.getByText(/not used by the demonstration simulation/)).toBeVisible();
  });
  it('shows known zero, explicit infiltration basis and declared provenance', () => {
    const specs: ArchetypeBuildingSpecs = { envelope_performance: { infiltration_ach: 0, infiltration_l_s_m2: null, infiltration_reference_basis: 'conditioned_volume', thermal_bridge_uplift_fraction: 0, source_references: ['Measured leakage source'], notes: ['Zero was deliberately supplied.'] } };
    render(<ArchetypeSpecsDetails specs={specs} />);
    const envelope = screen.getByRole('region', { name: 'Envelope performance specifications' });
    expect(within(envelope).getByText('0')).toBeVisible();
    expect(within(envelope).getByText('0%')).toBeVisible();
    expect(within(envelope).getByText('Conditioned volume')).toBeVisible();
    fireEvent.click(within(envelope).getByText('Sources & notes'));
    expect(within(envelope).getByText('Measured leakage source')).toBeVisible();
    expect(within(envelope).getByText('Zero was deliberately supplied.')).toBeVisible();
  });
  it('inspects schedules and retained profile values without mutating the source record', async () => {
    const specs: ArchetypeBuildingSpecs = { operating_profile: { profile_id: 'custom.office', values: { building_assumptions: { use: { heating_setpoint: { values: Array(24).fill(21) }, cooling_enabled: false, lighting_gain_w_m2: 0 } }, source_calendar: { calendar_year: 2026, active_dates: ['2026-10-21'], calendar_source: 'Explicit dates' } }, source_references: ['Study inputs'], notes: [] } };
    const saved = structuredClone(specs);
    render(<ArchetypeSpecsDetails specs={specs} />);
    const profile = screen.getByRole('region', { name: 'Operating profile specifications' });
    expect(within(profile).getByText('Constant · 21')).toBeVisible();
    expect(within(profile).getByText('No')).toBeVisible();
    fireEvent.click(within(profile).getByText('Constant · 21'));
    const schedule = within(profile).getByText('24 values').closest('details')!;
    fireEvent.click(within(profile).getByText('24 values'));
    await waitFor(() => expect(within(schedule).getAllByRole('listitem')).toHaveLength(24));
    fireEvent.click(within(profile).getByText('Additional profile inputs'));
    expect(within(profile).getByText('Explicit dates')).toBeVisible();
    expect(specs).toEqual(saved);
  });
});
