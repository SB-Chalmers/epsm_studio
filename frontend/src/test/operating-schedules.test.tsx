// SPDX-License-Identifier: MIT
import { describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { LIGHTING_IN_EQUIPMENT, OperatingSchedules, SERIES_COLOURS, dayOf, describeSetpoint, drawnSeries, schedules } from '../pages/OperatingSchedules';

const pins = (await import('../../../worker/epsm-packages.json')).default as { packages: Record<string, string> };
const programme = (id: string) => schedules.programmes.find(p => p.id === id)!;

describe('operating schedules', () => {
  it("are Core's hours for one week and twelve monthly means, for each use EPSM Data has a profile for", () => {
    expect(pins.packages.epsm_core).toBeTruthy();
    expect(schedules.programmes.map(p => p.id)).toEqual(['multi_family', 'single_family', 'office', 'school']);
    for (const p of schedules.programmes) for (const s of p.schedules) {
      expect(s.week).toHaveLength(168);
      expect(s.monthly).toHaveLength(12);
      if (s.kind === 'fraction') for (const v of s.week) expect(v).toBeGreaterThanOrEqual(0), expect(v).toBeLessThanOrEqual(1);
    }
  });

  it('gives every drawn schedule a fixed colour and leaves out a lighting schedule that scales nothing', () => {
    for (const p of schedules.programmes) for (const s of drawnSeries(p)) expect(SERIES_COLOURS).toHaveProperty([s.id]);
    expect(drawnSeries(programme('office')).some(s => s.id === 'lighting_fraction')).toBe(false);
    expect(drawnSeries(programme('school')).some(s => s.id === 'lighting_fraction')).toBe(true);
  });

  it('reads days and setpoints from the drawn week', () => {
    const people = programme('office').schedules.find(s => s.id === 'occupancy_fraction')!;
    expect(dayOf(people, 0)).toHaveLength(24);
    expect(Math.max(...dayOf(people, 0))).toBeGreaterThan(0);
    expect(Math.max(...dayOf(people, 6))).toBe(0);
    const heating = programme('multi_family').schedules.find(s => s.id === 'heating_setpoint')!;
    expect(describeSetpoint(heating)).toMatch(/°C/);
  });

  it('switches use, day and schedules, and keeps a table of the hours', () => {
    render(<MemoryRouter><OperatingSchedules/></MemoryRouter>);
    fireEvent.click(screen.getByRole('radio', { name: 'Office' }));
    expect(screen.getByRole('radio', { name: 'Office' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByText(/counts lighting in the equipment gain/)).toBeInTheDocument();
    const people = screen.getByRole('button', { name: 'People present' });
    fireEvent.click(people);
    expect(people).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(screen.getByRole('tab', { name: 'Sunday' }));
    const table = screen.getByRole('table', { name: /Office, Sunday/ });
    expect(within(table).getAllByRole('row')).toHaveLength(25);
    expect(screen.getByText(/runs on the project's own calendar/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Copy and edit this programme/ })).toHaveAttribute('href', '/materials/programme?use=office');
  });

  it('shows homes their lighting at 0 W/m² and says it is in household electricity', () => {
    cleanup();
    render(<MemoryRouter><OperatingSchedules/></MemoryRouter>);
    const lighting = screen.getByText('Lighting', { selector: 'dt' }).parentElement!;
    expect(lighting).toHaveTextContent('0');
    expect(within(lighting).getByText(LIGHTING_IN_EQUIPMENT)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: 'Office' }));
    expect(screen.queryByText(LIGHTING_IN_EQUIPMENT)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: 'School' }));
    expect(screen.getByText('Lighting', { selector: 'dt' })).toBeInTheDocument();
    expect(screen.queryByText(LIGHTING_IN_EQUIPMENT)).not.toBeInTheDocument();
  });
});
