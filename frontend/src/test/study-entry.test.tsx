// @vitest-environment jsdom
// SPDX-License-Identifier: MIT
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import type { Project } from '../domain/types';

const { memory, storage } = vi.hoisted(() => {
  const memory = new Map<string, unknown>();
  const storage = {
    get: async <T,>(key: string) => (memory.has(key) ? structuredClone(memory.get(key)) as T : null),
    set: async (key: string, value: unknown) => { memory.set(key, structuredClone(value)); },
    remove: async (key: string) => { memory.delete(key); },
  };
  return { memory, storage };
});
const studio = vi.hoisted(() => ({ account: { id: 'a', name: 'Alex Lind', initials: 'AL', email: '' }, projects: [] as Project[] }));
vi.mock('../state/StudioContext', () => ({ useStudio: () => studio, useAccount: () => null }));
vi.mock('../data/client', () => ({ studioClient: {}, studioDrafts: storage }));
vi.mock('../study/studyStore', async () => {
  const { createStudyStore: create } = await import('../study/store');
  let n = 0; let t = 0;
  return { studyStore: create(storage, () => new Date(Date.UTC(2026, 10, 30, 8, t++)), () => `s${++n}`) };
});

import { HomePage, ProjectOverview } from '../pages/WorkspacePages';
import { ProjectStudiesPage } from '../study/ProjectStudiesPage';
import { studyStore } from '../study/studyStore';

const project = { id: 'p1', name: 'Landala', description: '', buildings: [], contextBuildings: [], route: 'custom', siteType: 'hypothetical' } as unknown as Project;
const at = (ui: React.ReactNode) => render(<MemoryRouter>{ui}</MemoryRouter>);

beforeEach(() => { memory.clear(); studio.projects = [project]; });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('one way into a study', () => {
  it('asks Assess, Compare or Explore on Home and lists saved studies', async () => {
    const study = await studyStore.create('p1', 'compare');
    at(<HomePage/>);
    expect(screen.getByRole('link', { name: /Assess/ })).toHaveAttribute('href', '/studies/new?intent=assess');
    expect(screen.getByRole('link', { name: /Compare/ })).toHaveAttribute('href', '/studies/new?intent=compare');
    expect(screen.getByRole('link', { name: /Explore/ })).toHaveAttribute('href', '/studies/new?intent=explore');
    expect(await screen.findByRole('link', { name: 'Building comparison' })).toHaveAttribute('href', `/projects/p1/studies/${study.id}`);
    expect(screen.queryByText(/System status/)).not.toBeInTheDocument();
  });

  it('starts a study from the project overview with the project already chosen', () => {
    at(<ProjectOverview project={project} onRefresh={async () => undefined}/>);
    expect(screen.getAllByRole('link', { name: /Start a study/ })[0]).toHaveAttribute('href', '/studies/new?project=p1');
    expect(screen.queryByText(/baseline/i)).not.toBeInTheDocument();
  });

  it('lists, opens and deletes the studies of a project', async () => {
    await studyStore.create('p1', 'assess');
    const second = await studyStore.create('p1', 'uncertain');
    const user = userEvent.setup();
    at(<ProjectStudiesPage project={project} onRefresh={async () => undefined}/>);
    const rows = await screen.findAllByRole('row');
    expect(rows).toHaveLength(3);
    expect(within(rows[1]).getByRole('link', { name: 'Uncertainty study' })).toHaveAttribute('href', `/projects/p1/studies/${second.id}`);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    await user.click(screen.getByRole('button', { name: 'Delete Uncertainty study' }));
    await waitFor(() => expect(screen.getAllByRole('row')).toHaveLength(2));
    expect(await studyStore.list('p1')).toHaveLength(1);
  });

  it('points an empty project at starting its first study', async () => {
    at(<ProjectStudiesPage project={project} onRefresh={async () => undefined}/>);
    expect(await screen.findByRole('heading', { name: 'No studies yet' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Start a study/ })).toHaveAttribute('href', '/studies/new?project=p1');
  });
});
