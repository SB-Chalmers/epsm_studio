// @vitest-environment jsdom
// SPDX-License-Identifier: MIT
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { ProjectActions, ProjectCard } from '../components/ProjectActions';
import type { CaseResult, Project, Study } from '../domain/types';

const api = vi.hoisted(() => ({ duplicateProject: vi.fn(), updateProject: vi.fn(), deleteProject: vi.fn() }));
const removeDraft = vi.hoisted(() => vi.fn());
vi.mock('../data/client', () => ({ studioClient: api, studioDrafts: { remove: removeDraft } }));
const date = '2026-10-21T10:00:00Z';
const result: CaseResult = { id: 'case-1', buildingId: 'building-1', buildingName: 'Building', scenarioId: 'baseline__tmy', scenarioName: 'Reference', packageId: 'baseline', weatherId: 'tmy', engine: 'rc', status: 'completed', area: 100, annualEnergy: 10000, embodiedCarbon: 0, operationalCarbon: 1000, monthly: [], hourly: [] };
const completed: Study = { id: 'study-1', name: 'Window comparison', template: 'renovation', baselineId: null, assessmentPeriod: 50, packageIds: ['baseline'], weatherIds: ['tmy'], status: 'completed', scenarios: [{ id: 'baseline__tmy', name: 'Reference', packageId: 'baseline', weatherId: 'tmy' }], results: [result], attempts: [], durationMs: 8000, progress: 100, revision: 4, snapshot: [], demoFailure: false, updatedAt: date };
const project: Project = { id: 'project-1', ownerId: 'demo', name: 'Courtyard portfolio', description: 'Current project description', createdAt: date, updatedAt: date, revision: 4, route: 'map', siteType: 'actual', location: [11.9, 57.7], contextPreset: 'none', targetBoundary: null, contextBoundary: null, buildings: [], contextBuildings: [], baselines: [], studies: [completed] };
const refresh = vi.fn(async () => undefined);
function Path() { return <output data-testid="path">{useLocation().pathname}</output>; }
function projectUi(card = false, onDeleted?: () => Promise<void>, value = project) {
  return render(<MemoryRouter initialEntries={['/projects/project-1']}>
    {card ? <ProjectCard project={value} onRefresh={refresh} /> : <ProjectActions project={value} onRefresh={refresh} onDeleted={onDeleted} />}
    <Path />
  </MemoryRouter>);
}
beforeEach(() => {
  vi.clearAllMocks();
  removeDraft.mockResolvedValue(undefined);
  api.duplicateProject.mockResolvedValue({ ...project, id: 'copy-project', name: 'Courtyard portfolio copy', revision: 1, baselines: [], studies: [] });
  api.updateProject.mockResolvedValue(project);
  api.deleteProject.mockResolvedValue(undefined);
});
afterEach(cleanup);

describe('project management', () => {
  it('keeps card actions outside navigation links and previews the retained project', async () => {
    const user = userEvent.setup(); projectUi(true);
    expect(screen.getByRole('link', { name: project.name })).toHaveAttribute('href', '/projects/project-1');
    for (const button of screen.getAllByRole('button')) expect(button.closest('a')).toBeNull();
    await user.click(screen.getByRole('button', { name: `Preview project ${project.name}` }));
    const dialog = screen.getByRole('dialog', { name: `Preview project · ${project.name}` });
    expect(within(dialog).getByText('Revision 4')).toBeVisible();
    expect(within(dialog).getByText('No studies yet.')).toBeVisible();
    expect(within(dialog).queryByRole('link', { name: completed.name })).toBeNull();
    expect(api.updateProject).not.toHaveBeenCalled();
  });
  it('opens a clean duplicate and saves only explicit project metadata with its expected revision', async () => {
    const user = userEvent.setup(); projectUi();
    await user.click(screen.getByRole('button', { name: `Edit project ${project.name}` }));
    const dialog = screen.getByRole('dialog');
    await user.clear(within(dialog).getByLabelText('Project name'));
    await user.type(within(dialog).getByLabelText('Project name'), 'Renamed courtyard');
    await user.clear(within(dialog).getByLabelText('Description'));
    await user.type(within(dialog).getByLabelText('Description'), 'A new research question');
    await user.click(within(dialog).getByRole('button', { name: 'Save project details' }));
    await waitFor(() => expect(api.updateProject).toHaveBeenCalledWith('project-1', { name: 'Renamed courtyard', description: 'A new research question' }, 4));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await user.click(screen.getByRole('button', { name: `Duplicate project ${project.name}` }));
    await waitFor(() => expect(screen.getByTestId('path')).toHaveTextContent('/projects/copy-project'));
    expect(api.duplicateProject).toHaveBeenCalledWith('project-1');
  });
  it('confirms deletion, clears pending editor drafts and refreshes the surviving workspace', async () => {
    const user = userEvent.setup(); const deleted = vi.fn(async () => undefined); projectUi(false, deleted);
    await user.click(screen.getByRole('button', { name: `Delete project ${project.name}` }));
    const dialog = screen.getByRole('dialog');
    expect(api.deleteProject).not.toHaveBeenCalled();
    expect(within(dialog).getByText(/1 saved case results/)).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: 'Delete project' }));
    await waitFor(() => expect(screen.getByTestId('path')).toHaveTextContent('/projects'));
    expect(api.deleteProject).toHaveBeenCalledWith(project.id);
    expect(removeDraft).toHaveBeenCalledWith('study-editor:project-1:study-1');
    expect(deleted).toHaveBeenCalledOnce();
    expect(refresh).not.toHaveBeenCalled();
  });
  it('allows deletion of retained queued history without claiming that a worker is active', async () => {
    const user = userEvent.setup(); projectUi(false, undefined, { ...project, studies: [{ ...completed, status: 'queued' }] });
    await user.click(screen.getByRole('button', { name: `Delete project ${project.name}` }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByRole('button', { name: 'Delete project' })).toBeEnabled();
    expect(within(dialog).queryByText(/Cancel active jobs/)).toBeNull();
    await user.click(within(dialog).getByRole('button', { name: 'Delete project' }));
    await waitFor(() => expect(api.deleteProject).toHaveBeenCalledWith(project.id));
    expect(removeDraft).toHaveBeenCalledWith('add-buildings:project-1');
  });
});
