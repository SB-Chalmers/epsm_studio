// SPDX-License-Identifier: MIT
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { DayBars } from '../components/DayBars';
import { FRACTION_SCALE, SETPOINT_SCALE, createProgrammeClient, paintHours, snap, type SavedProgramme } from '../data/programmes';
import { newStudyDocument, type StudyDocument } from '../study/document';
import { inputProblems, variantCount } from '../study/inputs';
import { OPERATION_BINDING, chosenProgrammes, describeProgramme, programmeId, removeProgramme, setProgramme } from '../study/programmes';
import { findRecipe } from '../study/recipes';
import { versionTitle } from '../study/StudyNotebookPage';

const day = (value: number) => Array.from({ length: 24 }, () => value);

function saved(id: string, name: string): SavedProgramme {
  const week = { weekday: day(0.5), saturday: day(1), sunday: day(1) };
  return {
    id, name, use: 'office', values: {}, schedules: { occupancy_fraction: week },
    operation: { occupancy_fraction: { source: `Studio programme ${id}`, values: day(0.5) }, occupant_density_per_m2: 0.05 },
    totals: { occupied_hours: 2000, people_kwh_m2: 8, equipment_kwh_m2: 40, lighting_kwh_m2: 0, dhw_kwh_m2: 2, mean_heating_setpoint: 21 },
    versions: { epsm_core: '0.11.0' }, createdAt: '', updatedAt: '',
  };
}

function compareDocument(): StudyDocument {
  const recipe = findRecipe('compare')!;
  const document = newStudyDocument({ name: recipe.name, template: recipe.template });
  return { ...document, workflow: { ...document.workflow, ...structuredClone(recipe.workflow ?? {}) } };
}

describe('operating programmes students make', () => {
  it('snap hours to the scale and paint a run of hours on one day', () => {
    expect(snap(0.62, FRACTION_SCALE)).toBe(0.6);
    expect(snap(1.3, FRACTION_SCALE)).toBe(1);
    expect(snap(-0.2, FRACTION_SCALE)).toBe(0);
    expect(snap(20.74, SETPOINT_SCALE)).toBe(20.5);
    const week = { weekday: day(0), saturday: day(0), sunday: day(0) };
    const painted = paintHours(week, 'weekday', 10, 8, 1);
    expect(painted.weekday.slice(7, 12)).toEqual([0, 1, 1, 1, 0]);
    expect(painted.saturday).toBe(week.saturday);
  });

  it('are drawn as 24 sliders that keys change one step, five steps or to the ends', () => {
    const onChange = vi.fn();
    render(<DayBars values={day(0.5)} original={day(0.5)} scale={FRACTION_SCALE} colour="#257de0" label="People present on a weekday" onChange={onChange}/>);
    const sliders = screen.getAllByRole('slider');
    expect(sliders).toHaveLength(24);
    expect(sliders[8]).toHaveAccessibleName('08:00 to 09:00');
    expect(sliders[8]).toHaveAttribute('aria-valuetext', '50 %');
    fireEvent.keyDown(sliders[8], { key: 'ArrowUp' });
    fireEvent.keyDown(sliders[8], { key: 'PageDown' });
    fireEvent.keyDown(sliders[8], { key: 'End' });
    expect(onChange.mock.calls).toEqual([[8, 8, 0.55], [8, 8, 0.25], [8, 8, 1]]);
    fireEvent.focus(sliders[3]);
    expect(screen.getByText(/03:00–04:00: 50 %/)).toBeInTheDocument();
  });

  it('are compared as whole EPSM Core operations on the operation binding, and results name them', () => {
    const late = saved('11111111-1111-4111-8111-111111111111', 'Late office');
    const empty = saved('22222222-2222-4222-8222-222222222222', 'Empty office');
    const start = compareDocument();
    const one = setProgramme(start, late, true);
    expect(one.workflow.parameters).toEqual([{ binding: OPERATION_BINDING, kind: 'categorical', choices: [late.operation] }]);
    expect(inputProblems(one)).toEqual([]);
    expect(variantCount(one)).toBe(2);
    const two = setProgramme(one, empty, true);
    expect(chosenProgrammes(two).map(choice => programmeId(choice))).toEqual([late.id, empty.id]);
    expect(variantCount(two)).toBe(3);
    expect(describeProgramme(chosenProgrammes(two)[1], [late])).toBe('A programme that is not in your Material Database');
    expect(removeProgramme(removeProgramme(two, late.id), empty.id).workflow.parameters).toBeUndefined();
    const result = { scenarioId: 'v1', parameters: { operation: { programme_id: late.id } } };
    expect(versionTitle(result, [], [late])).toBe('Late office');
    expect(versionTitle(result, [])).toBe('Own programme');
  });

  it('are started, checked and saved on the Studio server', async () => {
    const calls: { method: string; url: string }[] = [];
    const fetch = (async (url: string, init: RequestInit = {}) => {
      calls.push({ method: init.method ?? 'GET', url });
      if (url === '/api/csrf') return new Response(JSON.stringify({ csrfToken: 'tok' }));
      return new Response(JSON.stringify(saved('a', 'Late office')), { status: 200 });
    }) as typeof globalThis.fetch;
    const client = createProgrammeClient({ fetch });
    await client.start('office school');
    await client.remove('a b');
    expect(calls.map(call => `${call.method} ${call.url}`)).toContain('GET /api/programmes/start?use=office%20school');
    expect(calls.at(-1)).toMatchObject({ method: 'DELETE', url: '/api/programmes/a%20b' });
  });
});
