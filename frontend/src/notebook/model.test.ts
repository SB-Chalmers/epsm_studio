// SPDX-License-Identifier: MIT
import { describe, expect, it } from 'vitest';
import type { StudyDocument } from '../domain/studyJourney';
import { editChoices, editFixed, editRange, removeInput, withoutStudyIdentity } from './model';

function document(): StudyDocument {
  return {
    format: 'epsm-study-spec/1', id: 'retained-study', metadata: { name: 'My question', tags: ['research'] },
    protocol: { question: 'What changes?', assumptions: ['Keep source evidence.'] }, reporting: { preferred: 'heating' },
    workflow: {
      format: 'epsm-workflow/1', template: 'lhs', template_version: 1,
      sampling: { method: 'lhs', samples: 20, seed: 42, correlation: null },
      subjects: [{ id: 'building-one', building: { format: 'epsm-building-1', retained: 'full model' }, source: null, group: 'group-a' }],
      model_inputs: {}, parameters: [], scenarios: [], weather: [], engines: ['epsm_rc'],
      engine_settings: { epsm_rc: { settings: { retained: 'owner settings' } } },
      baseline: false, outputs: [], execution: { executor: 'local', workers: 1 },
    },
  };
}

describe('notebook document edits', () => {
  it('changes one physical input without rewriting protocol, models, settings or source documents', () => {
    const original = document();
    const edited = editRange(original, 'geometry.footprint_area_m2', { min: 250, max: 2500, distribution: { kind: 'log_uniform' }, scope: 'per_building' });
    expect(edited.id).toBeUndefined();
    expect(edited.workflow.parameters).toEqual([expect.objectContaining({ binding: 'geometry.footprint_area_m2', unit: 'm2', min: 250, max: 2500, distribution: { kind: 'log_uniform' }, scope: 'per_building' })]);
    expect(edited.protocol).toEqual(original.protocol);
    expect(edited.reporting).toEqual(original.reporting);
    expect(edited.workflow.subjects).toEqual(original.workflow.subjects);
    expect(edited.workflow.engine_settings).toEqual(original.workflow.engine_settings);
    expect(original.workflow.parameters).toEqual([]);
    expect(original.id).toBe('retained-study');
  });
  it('keeps complete coupled choices and removes competing whole-object, leaf and alias inputs', () => {
    const original = editChoices(document(), 'hvac.airflow', [{ topology: 'S', envelope_infiltration_ach: 0.2, natural_exchange_ach: 0.5 }]);
    const varied = editRange(original, 'envelope.infiltration_ach', { min: 0.2, max: 0.8 });
    expect(varied.workflow.parameters).toEqual([expect.objectContaining({ binding: 'envelope.infiltration_ach', unit: '1/h' })]);
    const fixed = editFixed(varied, 'hvac.airflow.envelope_infiltration_ach', 0.4);
    expect(fixed.workflow.parameters).toEqual([]);
    expect(fixed.workflow.model_inputs).toEqual({ 'hvac.airflow.envelope_infiltration_ach': { value: 0.4, selector: {} } });
    const packages = editChoices(fixed, 'hvac.airflow', [{ topology: 'FTX', sensible_recovery_effectiveness: 0.8 }]);
    expect(packages.workflow.model_inputs).toEqual({});
    expect(packages.workflow.parameters).toEqual([expect.objectContaining({ choices: [{ topology: 'FTX', sensible_recovery_effectiveness: 0.8 }] })]);
  });
  it('keeps unfinished ranges, empty choices and unresolved values out of the document', () => {
    const original = document();
    expect(() => editRange(original, 'facade.wwr', { min: NaN, max: 0.4 })).toThrow('complete minimum');
    expect(() => editRange(original, 'facade.wwr', { min: 0.5, max: 0.2 })).toThrow('increasing');
    expect(() => editChoices(original, 'envelope.construction_set', [])).toThrow('complete alternative');
    expect(() => editFixed(original, 'envelope.construction_set', null)).toThrow('complete value');
    expect(original.workflow.parameters).toEqual([]);
  });
  it('requires explicit Monte Carlo distributions and finite-grid values', () => {
    const uncertain = document(); uncertain.workflow.sampling = { method: 'monte_carlo', samples: 200, seed: 17 };
    expect(() => editRange(uncertain, 'facade.wwr', { min: 0.15, max: 0.35 })).toThrow('explicit distribution');
    const choices = editChoices(uncertain, 'geometry.storeys', [2, 4, 6], { kind: 'integer' });
    expect((choices.workflow.parameters as unknown[])[0]).toMatchObject({ kind: 'integer', distribution: { kind: 'discrete', probabilities: null } });
    const finite = document(); finite.workflow.sampling = { method: 'grid', samples: 100, seed: 17 };
    expect(() => editRange(finite, 'facade.wwr', { min: 0.15, max: 0.35 })).toThrow('explicit choices');
  });
  it('retains hidden scope, selectors, applicability and reference values when reapplying a visible control', () => {
    const original = editRange(document(), 'facade.wwr', {
      min: 0.1, max: 0.3, baseline: 0.2, scope: 'per_group',
      selector: { subjects: ['building-one'], facades: ['south'] },
      appliesWhen: { 'geometry.storeys': 3 }, boundsPolicy: 'validate',
    });
    const changed = editRange(original, 'facade.default_wwr', { min: 0.15, max: 0.35 });
    expect((changed.workflow.parameters as unknown[])[0]).toMatchObject({ baseline: 0.2, scope: 'per_group',
      selector: { subjects: ['building-one'], facades: ['south'] }, applies_when: { 'geometry.storeys': 3 }, bounds_policy: 'validate' });
    const choices = editChoices(changed, 'facade.wwr', [0.15, 0.25, 0.35]);
    expect((choices.workflow.parameters as unknown[])[0]).toMatchObject({ baseline: 0.2, scope: 'per_group', selector: { facades: ['south'] } });
    const fixed = editFixed(choices, 'facade.default_wwr', 0.2);
    expect(fixed.workflow.model_inputs).toEqual({ 'facade.default_wwr': { value: 0.2, selector: { subjects: ['building-one'], facades: ['south'] } } });
  });
  it('strips only derived document-level identities and retains physical identities', () => {
    const original = document(); original.workflow.id = 'derived'; original.workflow.source_sha256 = 'old';
    const stripped = withoutStudyIdentity(original);
    expect(stripped.id).toBeUndefined(); expect(stripped.workflow.id).toBeUndefined(); expect(stripped.workflow.source_sha256).toBeUndefined();
    expect(stripped.workflow.subjects).toEqual(original.workflow.subjects);
    expect(removeInput(editFixed(original, 'facade.wwr', 0.2), 'facade.default_wwr').workflow.model_inputs).toEqual({});
  });
});
