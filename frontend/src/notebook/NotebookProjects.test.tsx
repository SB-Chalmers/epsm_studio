// SPDX-License-Identifier: MIT
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, useLocation } from 'react-router-dom';
import type { Project } from '../domain/types';
import { NotebookProjects } from './NotebookProjects';

const state = vi.hoisted(() => ({ projects: [] as Project[], refresh: vi.fn(async () => undefined) }));
const notebook = vi.hoisted(() => ({ list: vi.fn(), reset: vi.fn() }));
const api = vi.hoisted(() => ({ notebook: vi.fn(), updateProject: vi.fn(), duplicateProject: vi.fn(), deleteProject: vi.fn() }));
vi.mock('../data/client', () => ({ studioClient: api }));
vi.mock('../state/StudioContext', () => ({ useStudio: () => ({ account: { id: 'student-a' }, projects: state.projects, refresh: state.refresh }) }));

const project = {
  id: 'project-a', ownerId: 'student-a', name: 'Courtyard', description: 'Insulation alternatives',
  revision: 7, createdAt: '2026-10-22T08:00:00Z', updatedAt: '2026-10-22T09:00:00Z',
  route: 'custom', siteType: 'hypothetical', location: null, contextPreset: 'none',
  targetBoundary: null, contextBoundary: null, buildings: [], contextBuildings: [], baselines: [], studies: [],
  journeyStudies: Array.from({ length: 19 }, (_, index) => ({ id: `old-${index}` })),
} as unknown as Project;
function Location() { return <output data-testid="location">{useLocation().pathname}</output>; }
function show() { return render(<MemoryRouter initialEntries={['/projects']}><NotebookProjects /><Location /></MemoryRouter>); }

beforeEach(() => {
  vi.clearAllMocks(); state.projects = [project];
  api.notebook.mockResolvedValue(notebook);
  notebook.list.mockResolvedValue([{ id: 'notebook-a' }, { id: 'notebook-b' }]);
  notebook.reset.mockResolvedValue(undefined);
  api.updateProject.mockResolvedValue(project);
  api.duplicateProject.mockResolvedValue({ ...project, id: 'project-copy' });
  api.deleteProject.mockResolvedValue(undefined);
});
afterEach(cleanup);

describe('notebook project management', () => {
  it('searches project metadata and shows current notebook counts without retired building routes', async () => {
    const user = userEvent.setup(); show();
    expect(await screen.findByText('2 notebook studies')).toBeVisible();
    expect(screen.queryByText('19 notebook studies')).toBeNull();
    expect(screen.getByRole('link', { name: /New project/ })).toHaveAttribute('href', '/projects/new');
    for (const link of screen.getAllByRole('link')) expect(link.getAttribute('href')).not.toContain('/buildings');
    await user.type(screen.getByLabelText('Search projects'), 'no match');
    expect(screen.getByText('No matching projects')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(screen.getByRole('article', { name: 'Project Courtyard' })).toBeVisible();
    for (const button of within(screen.getByRole('article')).getAllByRole('button')) expect(button.closest('a')).toBeNull();
  });
  it('saves only name and description with the captured project revision', async () => {
    const user = userEvent.setup(); show();
    await user.click(screen.getByRole('button', { name: 'Edit project Courtyard' }));
    const dialog = screen.getByRole('dialog', { name: 'Edit project · Courtyard' });
    await user.clear(within(dialog).getByLabelText('Project name'));
    await user.type(within(dialog).getByLabelText('Project name'), 'New courtyard question');
    await user.clear(within(dialog).getByLabelText('Description'));
    await user.type(within(dialog).getByLabelText('Description'), 'A material comparison');
    await user.click(within(dialog).getByRole('button', { name: 'Save project details' }));
    await waitFor(() => expect(api.updateProject).toHaveBeenCalledWith('project-a', { name: 'New courtyard question', description: 'A material comparison' }, 7));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(notebook.reset).not.toHaveBeenCalled();
  });
  it('duplicates project inputs through the existing client without copying notebook rows', async () => {
    const user = userEvent.setup(); show();
    await user.click(screen.getByRole('button', { name: 'Duplicate project inputs for Courtyard' }));
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/projects/project-copy'));
    expect(api.duplicateProject).toHaveBeenCalledWith('project-a');
    expect(notebook.reset).not.toHaveBeenCalled();
  });
  it('deletes project and notebook drafts only after confirming the fresh notebook count', async () => {
    const user = userEvent.setup(); show();
    await user.click(screen.getByRole('button', { name: 'Delete project Courtyard' }));
    const dialog = screen.getByRole('dialog', { name: 'Delete project · Courtyard' });
    expect(await within(dialog).findByText('This removes the project, its inputs, 2 notebook studies and their recoverable drafts.')).toBeVisible();
    expect(api.deleteProject).not.toHaveBeenCalled(); expect(notebook.reset).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Delete project and notebooks' }));
    await waitFor(() => expect(notebook.reset).toHaveBeenCalledWith('project-a'));
    expect(api.deleteProject).toHaveBeenCalledWith('project-a');
    expect(api.deleteProject.mock.invocationCallOrder[0]).toBeLessThan(notebook.reset.mock.invocationCallOrder[0]);
  });
  it('requires confirmation again when notebook membership changes before deletion', async () => {
    const user = userEvent.setup(); show();
    await screen.findByText('2 notebook studies');
    await user.click(screen.getByRole('button', { name: 'Delete project Courtyard' }));
    const dialog = screen.getByRole('dialog');
    await within(dialog).findByText(/2 notebook studies and their recoverable drafts/);
    notebook.list.mockResolvedValue([{ id: 'a' }, { id: 'b' }, { id: 'new' }]);
    await user.click(within(dialog).getByRole('button', { name: 'Delete project and notebooks' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('notebook count changed');
    expect(within(dialog).getByText(/3 notebook studies and their recoverable drafts/)).toBeVisible();
    expect(api.deleteProject).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Delete project and notebooks' }));
    await waitFor(() => expect(notebook.reset).toHaveBeenCalledWith('project-a'));
  });
});
