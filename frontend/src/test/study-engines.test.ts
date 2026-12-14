// SPDX-License-Identifier: MIT
import { describe, expect, it } from 'vitest';
import { newStudyDocument } from '../study/document';
import { DEFAULT_ENGINES, setEngine, studyEngines } from '../study/engines';

describe('simulation engines', () => {
  const study = newStudyDocument({ name: 'Wall study', template: 'lhs' });

  it('reads the package default when the study has not chosen', () => {
    expect(study.workflow.engines).toBeUndefined();
    expect(studyEngines(study)).toEqual(DEFAULT_ENGINES);
  });

  it('writes unique engines in a fixed order', () => {
    const both = setEngine(study, 'energyplus', true);
    expect(both.workflow.engines).toEqual(['epsm_rc', 'energyplus']);
    expect(setEngine(both, 'energyplus', true).workflow.engines).toEqual(['epsm_rc', 'energyplus']);
    expect(setEngine(both, 'epsm_rc', false).workflow.engines).toEqual(['energyplus']);
  });

  it('refuses to remove the last engine', () => {
    const one = setEngine(setEngine(study, 'energyplus', true), 'epsm_rc', false);
    expect(setEngine(one, 'energyplus', false)).toBe(one);
  });
});
