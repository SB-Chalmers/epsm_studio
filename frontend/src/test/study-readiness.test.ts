// SPDX-License-Identifier: MIT
import { describe, expect, it } from 'vitest';
import { draftBuilding } from '../components/spatial';
import type { Building } from '../domain/types';
import { caseLimitProblem, studyCaseCount, studyNeeds } from '../study/readiness';
import { setInput } from '../study/inputs';
import { studyEngines } from '../study/engines';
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

  it('counts the cases of a run and says when the account may not run that many at once', () => {
    const compare = setWeather(setSubject(recipeDocument('compare'), building(), true), 2023, [11.97, 57.7]);
    const versions = setInput(compare, 'geometry.orientation_deg', { mode: 'versions', values: [0, 90, 180] });
    const cases = studyCaseCount(versions);
    expect(cases).toBe(4 * studyEngines(versions).length);
    expect(caseLimitProblem(versions, cases)).toBe('');
    expect(caseLimitProblem(versions, undefined)).toBe('');
    expect(caseLimitProblem(versions, cases - 1)).toBe(`This study has ${cases} cases and Studio runs at most ${cases - 1} in one run. Pick fewer buildings, versions or engines, or download the study and run it on Vera.`);
  });
});
