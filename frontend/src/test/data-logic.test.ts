// SPDX-License-Identifier: MIT
import { describe, expect, it } from 'vitest';
import { getProjectInputIssues } from '../domain/projectInputReview';
import { seedProjects } from '../data/fixtures';
describe('browser project input review', () => {
  it('keeps missing browser projection fields explicit without engine readiness claims', () => {
    const [project] = seedProjects('demo-alex', Date.now());
    expect(getProjectInputIssues(project)).toEqual([]);
    project.buildings[0].fields.year.value = null;
    expect(getProjectInputIssues(project)).toContain('Landala 01: resolve year.');
  });
  it('rejects invalid outlines and boundaries in the editable project projection', () => {
    const [project] = seedProjects('demo-alex', Date.now());
    project.buildings[0].footprint = [[11.965, 57.698], [11.966, 57.699], [11.965, 57.699], [11.966, 57.698]];
    project.contextBoundary = [[0, 0], [1, 1], [0, 1], [1, 0]];
    project.targetBoundary = [[0, 0], [1, 0], [2, 0]];
    const issues = getProjectInputIssues(project);
    expect(issues.some(issue => issue.startsWith('Landala 01: The outline crosses'))).toBe(true);
    expect(issues.some(issue => issue.startsWith('Context boundary: The outline crosses'))).toBe(true);
    expect(issues.some(issue => issue.startsWith('Simulation-target boundary:'))).toBe(true);
  });
  it('rejects fractional storeys, impossible years, nonfinite component heights and invalid site containment', () => {
    const [project] = seedProjects('demo-alex', Date.now());
    project.buildings[0].fields.storeys.value = 2.5; project.buildings[0].fields.year.value = 100000;
    project.buildings[0].components[0].height = Infinity;
    project.contextBoundary = [[0, 0], [1, 0], [1, 1], [0, 1]];
    const issues = getProjectInputIssues(project);
    expect(issues).toContain('Landala 01: storeys must be a positive whole number.');
    expect(issues).toContain('Landala 01: construction year must be a whole year between 1 and 2100.');
    expect(issues).toContain('Landala 01 / Main volume: provide a finite positive component height.');
    expect(issues).toContain('The context boundary must contain the entire simulation-target boundary.');
    expect(issues).toContain('Landala 01: expand context to contain the full building footprint.');
  });
});
