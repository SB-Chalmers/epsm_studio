// SPDX-License-Identifier: MIT
import { describe, expect, it } from 'vitest';
import { draftBuilding } from '../components/spatial';
import type { Building } from '../domain/types';
import { studyNeeds } from '../study/readiness';
import { setStandardPackage } from '../study/renovation';
import { recipeDocument } from '../study/store';
import { setSubject } from '../study/subjects';
import { setWeather } from '../study/weather';

const building = (): Building => ({ ...draftBuilding('Courtyard house', [[0, 0], [20, 0], [20, 12], [0, 12]], 'local', 9, 3), id: 'b1' });
const steps = (needs: { step: string }[]) => needs.map(need => need.step);

describe('what a study still needs before it runs', () => {
  it('lists buildings and weather for a new assessment, step by step', () => {
    const needs = studyNeeds(recipeDocument('assess'), { hasLocation: true });
    expect(needs).toEqual([{ step: 'buildings', text: 'Pick at least one building.' }, { step: 'weather', text: 'Choose a weather year.' }]);
  });

  it('asks for the project location first when the project has none', () => {
    expect(studyNeeds(recipeDocument('assess'), { hasLocation: false }).find(need => need.step === 'weather')?.text).toBe("Set the project's location, then choose a weather year.");
  });

  it('is empty once the study has a building and weather', () => {
    const ready = setWeather(setSubject(recipeDocument('assess'), building(), true), 2023, [11.97, 57.7]);
    expect(studyNeeds(ready, { hasLocation: true })).toEqual([]);
  });

  it('asks a comparison for something to compare and a package study for a package', () => {
    const base = (id: 'compare' | 'packages') => setWeather(setSubject(recipeDocument(id), building(), true), 2023, [11.97, 57.7]);
    expect(steps(studyNeeds(base('compare'), { hasLocation: true }))).toEqual(['inputs']);
    expect(steps(studyNeeds(base('packages'), { hasLocation: true }))).toEqual(['packages']);
    expect(studyNeeds(setStandardPackage(base('packages'), 'envelope', true), { hasLocation: true })).toEqual([]);
  });

  it('asks for a name', () => {
    const unnamed = recipeDocument('assess');
    unnamed.metadata.name = ' ';
    expect(steps(studyNeeds(unnamed, { hasLocation: true }))[0]).toBe('question');
  });
});
