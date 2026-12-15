// SPDX-License-Identifier: MIT
import { describe, expect, it } from 'vitest';
import { newStudyDocument } from '../study/document';
import { DEFAULT_ENGINES, RC_SETTINGS, setEngine, studyEngines, syncEngineSettings } from '../study/engines';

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

describe('engine settings', () => {
  it('gives EPSM RC the settings it needs from the start', () => {
    const study = newStudyDocument({ name: 'Wall study', template: 'comparative' });
    expect(study.workflow.engine_settings).toEqual({ epsm_rc: { settings: RC_SETTINGS } });
  });

  it('drops RC settings when RC is turned off and writes them again when it is back', () => {
    const study = newStudyDocument({ name: 'Wall study', template: 'lhs' });
    const energyPlus = setEngine(setEngine(study, 'energyplus', true), 'epsm_rc', false);
    expect(energyPlus.workflow.engine_settings).toBeUndefined();
    expect(setEngine(energyPlus, 'epsm_rc', true).workflow.engine_settings).toEqual({ epsm_rc: { settings: RC_SETTINGS } });
  });

  it('fills in settings for a study saved before Studio wrote them', () => {
    const study = newStudyDocument({ name: 'Old study', template: 'lhs' });
    const { engine_settings: _settings, ...workflow } = study.workflow;
    const old = { ...study, workflow: workflow as typeof study.workflow };
    expect(syncEngineSettings(old).workflow.engine_settings).toEqual({ epsm_rc: { settings: RC_SETTINGS } });
    expect(syncEngineSettings(study)).toBe(study);
  });
});
