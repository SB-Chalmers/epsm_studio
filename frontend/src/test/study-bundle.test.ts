// SPDX-License-Identifier: MIT
import { afterEach, describe, expect, it, vi } from 'vitest';
import { assertFiniteJson, newStudyDocument, STUDY_OUTPUTS } from '../study/document';
import { RC_SETTINGS } from '../study/engines';
import { downloadStudyBundle, studyBundleFilename, studyBundleText } from '../study/bundle';

const RC = { epsm_rc: { settings: RC_SETTINGS } };

afterEach(() => vi.restoreAllMocks());

describe('study document', () => {
  it('writes only the student choices and leaves the rest to package defaults', () => {
    expect(newStudyDocument({ name: 'Wall comparison', question: 'Which wall uses less heating?', template: 'comparative' })).toEqual({
      format: 'epsm-study-spec/1',
      metadata: { name: 'Wall comparison' },
      protocol: { question: 'Which wall uses less heating?' },
      workflow: { format: 'epsm-workflow/1', template: 'comparative', baseline: true, sampling: { method: 'grid' }, outputs: STUDY_OUTPUTS, engine_settings: RC },
      reporting: {},
    });
  });

  it('starts each template the way WorkflowSpec.template() does', () => {
    expect(newStudyDocument({ name: 'a', template: 'lhs' }).workflow).toEqual({ format: 'epsm-workflow/1', template: 'lhs', outputs: STUDY_OUTPUTS, engine_settings: RC });
    expect(newStudyDocument({ name: 'a', template: 'monte_carlo' }).workflow).toEqual({ format: 'epsm-workflow/1', template: 'monte_carlo', sampling: { method: 'monte_carlo' }, outputs: STUDY_OUTPUTS, engine_settings: RC });
    const first = newStudyDocument({ name: 'a', template: 'comparative' });
    (first.workflow.sampling as { method: string }).method = 'changed';
    expect(newStudyDocument({ name: 'b', template: 'comparative' }).workflow.sampling).toEqual({ method: 'grid' });
  });

  it('rejects values that are not plain JSON', () => {
    expect(() => assertFiniteJson({ a: [1, 'x', null, { b: true }] })).not.toThrow();
    expect(() => assertFiniteJson({ a: Number.NaN })).toThrow('study.a must be a finite number.');
    expect(() => assertFiniteJson({ a: [Infinity] })).toThrow('study.a[0] must be a finite number.');
    expect(() => assertFiniteJson({ a: undefined })).toThrow('study.a must be plain JSON.');
    expect(() => assertFiniteJson({ a: new Date() })).toThrow('study.a must be plain JSON.');
  });
});

describe('study bundle', () => {
  const study = newStudyDocument({ name: 'Trä väggar: test!', template: 'lhs' });

  it('names the file after the study', () => {
    expect(studyBundleFilename(study)).toBe('tra-vaggar-test.study.json');
    expect(studyBundleFilename(newStudyDocument({ name: '***', template: 'lhs' }))).toBe('study.study.json');
  });

  it('is the study document as JSON, without an id', () => {
    const parsed = JSON.parse(studyBundleText({ ...study, id: 'not-ours' } as never));
    expect(parsed).toEqual(study);
    expect(parsed).not.toHaveProperty('id');
  });

  it('needs a study name', () => {
    expect(() => studyBundleText(newStudyDocument({ name: '  ', template: 'lhs' }))).toThrow('Give the study a name before downloading it.');
  });

  it('downloads through the browser', () => {
    const create = vi.fn(() => 'blob:study');
    const revoke = vi.fn();
    vi.stubGlobal('URL', { ...URL, createObjectURL: create, revokeObjectURL: revoke });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    downloadStudyBundle(study);
    expect(click).toHaveBeenCalledOnce();
    const anchor = click.mock.instances[0] as unknown as HTMLAnchorElement;
    expect(anchor.download).toBe('tra-vaggar-test.study.json');
    expect(revoke).toHaveBeenCalledWith('blob:study');
    vi.unstubAllGlobals();
  });
});
