// @vitest-environment jsdom
// SPDX-License-Identifier: MIT
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { demoBuilding } from '../data/fixtures';
import { draftBuilding } from '../components/spatial';
import { newStudyDocument } from '../study/document';
import { buildingChoice, footprintInMetres, setSubject, studySubjectIds, subjectFor, syncSubjects } from '../study/subjects';
import type { Building } from '../domain/types';

const { memory, storage } = vi.hoisted(() => {
  const memory = new Map<string, unknown>();
  const storage = {
    get: async <T,>(key: string) => (memory.has(key) ? structuredClone(memory.get(key)) as T : null),
    set: async (key: string, value: unknown) => { memory.set(key, structuredClone(value)); },
    remove: async (key: string) => { memory.delete(key); },
  };
  return { memory, storage };
});
const client = vi.hoisted(() => ({ buildings: [] as unknown[] }));
vi.mock('../data/client', () => ({ studioClient: { getProject: async (id: string) => ({ id, buildings: client.buildings }) }, studioDrafts: {}, serverMode: false }));
vi.mock('../study/studyStore', async () => {
  const { createStudyStore: create } = await import('../study/store');
  return { studyStore: create(storage, () => new Date('2026-12-14T08:00:00Z'), () => 's1') };
});

import { StudyNotebookPage } from '../study/StudyNotebookPage';
import { studyStore } from '../study/studyStore';

const drawn = (): Building => ({ ...draftBuilding('Courtyard house', [[0, 0], [20, 0], [20, 12], [0, 12]], 'local', 9, 3), id: 'b-drawn' });
const study = () => newStudyDocument({ name: 'Study', template: 'comparative' });

beforeEach(() => { memory.clear(); client.buildings = []; });
afterEach(cleanup);

describe('the buildings a study covers', () => {
  it('writes a drawn source with the footprint in metres, storeys, storey height and what the building is', () => {
    expect(subjectFor(drawn())).toEqual({
      id: 'b-drawn', building: null,
      source: {
        kind: 'drawn', footprint: { exterior: [[0, 0], [20, 0], [20, 12], [0, 12]], holes: [] }, geometry: { storeys: 3, storey_height_m: 3 },
        model: { type: 'multi_family', construction_year: 1980, heating: 'district_heat', ventilation: 'F' },
      },
    });
  });

  it('maps the heating and fabric the Buildings page holds', () => {
    const edited = (changes: Partial<Record<'heating' | 'fabric' | 'ventilation', string | null>>): Building => {
      const building = drawn();
      for (const [key, value] of Object.entries(changes)) building.fields[key as 'heating'] = { value: value ?? null, origin: 'override', source: '' };
      return building;
    };
    const model = (building: Building) => (subjectFor(building).source as { model: Record<string, unknown> }).model;
    expect(model(edited({ heating: 'Heat pump', fabric: 'advanced', ventilation: 'ftx' }))).toEqual({ type: 'multi_family', construction_year: 1980, heating: 'heat_pump', ventilation: 'FTX', renovation_state: 'advanced' });
    expect(model(edited({ heating: 'fuel', ventilation: 'Natural' }))).toEqual({ type: 'multi_family', construction_year: 1980, heating: 'fuel' });
    expect(buildingChoice(edited({ heating: 'Solar panels' })).problem).toBe('Add its heating on the Buildings page first.');
  });

  it('measures map buildings in metres from their own centre, north up', () => {
    const ring = footprintInMetres(demoBuilding(0));
    const xs = ring.map(p => p[0]), ys = ring.map(p => p[1]);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(28.6, 0);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(30.1, 0);
    expect(Math.abs(xs.reduce((a, b) => a + b) / xs.length)).toBeLessThan(0.01);
  });

  it('says plainly why a building can\'t be added', () => {
    expect(buildingChoice(demoBuilding(3)).problem).toBe('Add its height and number of storeys on the Buildings page first.');
    expect(buildingChoice(demoBuilding(8)).problem).toMatch(/different heights/);
    expect(buildingChoice(demoBuilding(0)).problem).toBeNull();
    const generic = { ...drawn(), fields: { ...drawn().fields, function: { value: 'generic', origin: 'override' as const, source: '' }, year: { value: null, origin: 'missing' as const, source: '' } } };
    expect(buildingChoice(generic).problem).toBe('Add its function (single-family, multi-family, office or school) and construction year on the Buildings page first.');
  });

  it('adds and removes buildings, and drops the field when none are left', () => {
    const one = setSubject(study(), drawn(), true);
    expect(studySubjectIds(one)).toEqual(['b-drawn']);
    expect('subjects' in setSubject(one, drawn(), false).workflow).toBe(false);
  });

  it('picks up changes made on the Buildings page and drops deleted buildings', () => {
    const chosen = setSubject(setSubject(study(), drawn(), true), demoBuilding(0), true);
    const taller = { ...drawn(), fields: { ...drawn().fields, height: { value: 12, origin: 'override' as const, source: '' } }, components: drawn().components.map(c => ({ ...c, height: 12 })) };
    const synced = syncSubjects(chosen, [taller]);
    expect(studySubjectIds(synced)).toEqual(['b-drawn']);
    expect(synced.workflow.subjects).toEqual([subjectFor(taller)]);
    expect(syncSubjects(synced, [taller])).toBe(synced);
  });
});

describe('the Buildings step', () => {
  it('ticks buildings into the study and explains the ones it can\'t take', async () => {
    client.buildings = [drawn(), demoBuilding(3)];
    const saved = await studyStore.create('p1', 'compare');
    const user = userEvent.setup();
    render(<MemoryRouter initialEntries={[`/projects/p1/studies/${saved.id}/buildings`]}><Routes><Route path="/projects/:id/studies/:studyId/:step?" element={<StudyNotebookPage/>}/></Routes></MemoryRouter>);
    const house = await screen.findByRole('checkbox', { name: /Courtyard house/ });
    expect(screen.getByRole('checkbox', { name: /Chalmers 04/ })).toBeDisabled();
    expect(screen.getByText('Add its height and number of storeys on the Buildings page first.')).toBeInTheDocument();
    await user.click(house);
    await waitFor(async () => expect(studySubjectIds((await studyStore.get('p1', saved.id)).document)).toEqual(['b-drawn']));
  });
});
