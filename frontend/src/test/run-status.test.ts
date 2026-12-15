// SPDX-License-Identifier: MIT
import { describe, expect, it } from 'vitest';
import { describeRun, type Run } from '../data/runs';

const run = (extra: Partial<Run>): Run => ({
  id: 'r', studyId: 's', projectId: 'p', status: 'completed', reason: '', cancelRequested: false, attempts: 1,
  cases: { total: 1, succeeded: 1, failed: 0 }, versions: {}, outputs: [], createdAt: '', ...extra,
} as Run);

describe('a finished run in plain words', () => {
  it('counts cases for a study of versions', () => {
    expect(describeRun(run({}))).toBe('Finished. The case ran.');
    expect(describeRun(run({ kind: 'variants', cases: { total: 4, succeeded: 4, failed: 0 } }))).toBe('Finished. All 4 cases ran.');
  });
  it('says every package ran for a package study, whose one case runs them all', () => {
    expect(describeRun(run({ kind: 'packages' }))).toBe('Finished. Every package ran.');
  });
});
