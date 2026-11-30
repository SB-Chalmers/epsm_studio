// SPDX-License-Identifier: MIT
import { openDB } from 'idb';
import type { Account, DraftPatch, Project, RenovationPackage, Settings, StudioClient } from '../domain/types';
import { accounts, catalogue, defaultSettings, sample, seedProjects, weather } from './fixtures';
import { createJourneyClient } from './journeyClient';
import { createNotebookAdapter } from '../notebook/adapter';

export class StudioError extends Error {
  constructor(public code: 'AUTH_REQUIRED' | 'NOT_FOUND' | 'REVISION_CONFLICT' | 'INVALID_INPUT' | 'BUSY', message: string) { super(message); this.name = 'StudioError'; }
}
interface Workspace { version: 1 | 2; sessionId: string | null; projects: Project[]; settings: Record<string, Settings>; customPackages: Record<string, RenovationPackage[]>; jobPackages: Record<string, RenovationPackage[]>; drafts: Record<string, Record<string, unknown>>; }
interface ClientOptions { databaseName?: string; now?: () => number; }
const copy = <T,>(value: T): T => structuredClone(value);
function invalid(message: string): never { throw new StudioError('INVALID_INPUT', message); }
const uid = (prefix: string) => `${prefix}-${crypto.randomUUID()}`;
function initialWorkspace(now: number): Workspace {
  const projects = accounts.flatMap(account => seedProjects(account.id, now));
  return { version: 2, sessionId: null, projects, customPackages: {}, jobPackages: {}, drafts: {}, settings: Object.fromEntries(accounts.map(account => [account.id, copy(defaultSettings)])) };
}


function clearProjectDrafts(state: Workspace, ownerId: string, projectId: string, studyId?: string) {
  const drafts = state.drafts[ownerId] ?? {};
  for (const key of Object.keys(drafts)) {
    const editor = `study-editor:${projectId}${studyId ? `:${studyId}` : ''}`;
    if (key === editor || key.startsWith(`${editor}:`) || key === `journey-editor:${projectId}:${studyId}` || (!studyId && key.startsWith(`journey-editor:${projectId}:`)) || (!studyId && [`buildings:${projectId}`, `add-buildings:${projectId}`, `baseline:${projectId}`, `study-new:${projectId}`].includes(key))) delete drafts[key];
  }
}

/** Local async adapter. Replace this boundary with authenticated API requests later. */
export function createStudioClient(options: ClientOptions = {}): StudioClient {
  const now = options.now ?? Date.now;
  const database = () => openDB(options.databaseName ?? 'epsm-studio-demo-v1', 1, { upgrade(db) { if (!db.objectStoreNames.contains('workspace')) db.createObjectStore('workspace'); } });
  let queue: Promise<unknown> = Promise.resolve();
  function transact<T>(fn: (state: Workspace) => T): Promise<T> {
    const operation = queue.then(async () => {
      const db = await database();
      try {
        const tx = db.transaction('workspace', 'readwrite');
        const stored = await tx.store.get('state') as Workspace | undefined;
        const state = stored ?? initialWorkspace(now());
        if (state.version !== 1 && state.version !== 2) throw new Error('This workspace version is newer than this application. Your stored data has been preserved.');
        if (state.version === 1) {
          // Additive migration: old study records, results and recovery keys remain intact.
          for (const project of state.projects) project.journeyStudies ??= [];
          state.version = 2;
        }
        state.customPackages ??= {}; state.jobPackages ??= {}; state.drafts ??= {};
        const result = fn(state);
        await tx.store.put(state, 'state');
        await tx.done;
        return copy(result);
      } finally { db.close(); }
    });
    queue = operation.catch(() => undefined);
    return operation;
  }
  function owner(state: Workspace): Account { const account = accounts.find(item => item.id === state.sessionId); if (!account) throw new StudioError('AUTH_REQUIRED', 'Sign in to open your workspace.'); return account; }
  function projectFor(state: Workspace, id: string): Project { const account = owner(state); const project = state.projects.find(item => item.id === id && item.ownerId === account.id); if (!project) throw new StudioError('NOT_FOUND', 'Project not found in your workspace.'); return project; }
  function touch(project: Project) { project.updatedAt = new Date(Math.max(now(), new Date(project.updatedAt).getTime() + 1)).toISOString(); }

  return {
    notebook: async () => {
      const account = await transact(state => owner(state));
      return createNotebookAdapter(account.id, { databaseName: options.databaseName ? `${options.databaseName}-notebook-v1` : 'epsm-studio-notebook-v1', now, seed: false });
    },
    journey: createJourneyClient({ transaction: operation => transact(state => operation(id => projectFor(state, id), (projectId, studyId) => { const project = projectFor(state, projectId); clearProjectDrafts(state, project.ownerId, projectId, studyId); })), now, touch }),
    getSession: () => transact(state => accounts.find(account => account.id === state.sessionId) ?? null),
    drafts: createStudioDrafts(options),
    getAccounts: () => transact(() => accounts),
    signInDemo: (accountId = accounts[0].id) => transact(state => { const account = accounts.find(item => item.id === accountId); if (!account) invalid('Choose an available demo account.'); state.sessionId = account.id; return account; }),
    signOut: () => transact(state => { state.sessionId = null; }),
    getSettings: () => transact(state => state.settings[owner(state).id]),
    updateSettings: patch => transact(state => {
      const account = owner(state); const next = { ...state.settings[account.id] };
      if (patch.density !== undefined) next.density = patch.density;
      if (patch.reducedMotion !== undefined) next.reducedMotion = patch.reducedMotion;
      if (!['comfortable', 'compact'].includes(next.density) || typeof next.reducedMotion !== 'boolean') invalid('Choose supported display settings.');
      state.settings[account.id] = next; return next;
    }),
    resetWorkspace: () => transact(state => { const account = owner(state); const fresh = initialWorkspace(now()); state.projects = [...state.projects.filter(project => project.ownerId !== account.id), ...fresh.projects.filter(project => project.ownerId === account.id)]; state.settings[account.id] = copy(defaultSettings); state.customPackages[account.id] = []; state.drafts[account.id] = {}; }),
    listProjects: () => transact(state => state.projects.filter(project => project.ownerId === owner(state).id).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))),
    getProject: id => transact(state => projectFor(state, id)),
    createProject: input => transact(state => { const account = owner(state); if (!input.name.trim()) invalid('Give your project a name.'); if (!['custom', 'map'].includes(input.route) || !['hypothetical', 'actual'].includes(input.siteType)) invalid('Choose a supported project route and site type.'); const stamp = new Date(now()).toISOString(); const project: Project = { id: uid('project'), ownerId: account.id, name: input.name.trim(), description: input.description ?? '', route: input.route, siteType: input.siteType, createdAt: stamp, updatedAt: stamp, revision: 1, location: copy(input.location ?? null), contextPreset: input.contextPreset ?? 'none', targetBoundary: copy(input.targetBoundary ?? null), contextBoundary: copy(input.contextBoundary ?? null), buildings: copy(input.buildings ?? []), contextBuildings: copy(input.contextBuildings ?? []), baselines: [], studies: [] }; state.projects.push(project); return project; }),
    updateProject: (id: string, patch: DraftPatch, expectedRevision: number) => transact(state => { const project = projectFor(state, id); if (project.revision !== expectedRevision) throw new StudioError('REVISION_CONFLICT', 'This draft changed in another view. Reload it before saving.'); if (patch.name !== undefined && !patch.name.trim()) invalid('Give your project a name.'); if ((patch.route !== undefined && !['custom', 'map'].includes(patch.route)) || (patch.siteType !== undefined && !['hypothetical', 'actual'].includes(patch.siteType))) invalid('Choose a supported project route and site type.'); const allowed: DraftPatch = {}; for (const key of ['name', 'description', 'route', 'siteType', 'location', 'contextPreset', 'targetBoundary', 'contextBoundary', 'buildings', 'contextBuildings'] as const) if (key in patch) Object.assign(allowed, { [key]: copy(patch[key]) }); const changesInputs = (['route', 'siteType', 'location', 'contextPreset', 'targetBoundary', 'contextBoundary', 'buildings', 'contextBuildings'] as const).some(key => key in allowed && JSON.stringify(project[key]) !== JSON.stringify(allowed[key])); Object.assign(project, allowed); if (changesInputs) project.revision++; touch(project); return project; }),
    deleteProject: id => transact(state => { const project = projectFor(state, id); for (const study of project.studies) delete state.jobPackages[study.id]; clearProjectDrafts(state, project.ownerId, project.id); state.projects = state.projects.filter(item => item.id !== id); }),
    duplicateProject: id => transact(state => { const source = projectFor(state, id); const stamp = new Date(now()).toISOString(); const project: Project = { ...copy(source), id: uid('project'), ownerId: owner(state).id, name: `${source.name} · copy`, createdAt: stamp, updatedAt: stamp, revision: 1, baselines: [], studies: [], journeyStudies: [] }; state.projects.push(project); return project; }),
    getCatalogue: () => transact(() => catalogue),
    // Historical labels only. Scientific weather authoring belongs to journey specifications.
    getWeather: () => transact(() => weather),
    getSampleBuildings: () => transact(() => sample),
  };
}
export const studioClient = createStudioClient();


export interface StudioDrafts {
  get<T>(key: string): Promise<T | null>;
  set<T>(key: string, value: T): Promise<void>;
  remove(key: string): Promise<void>;
}
/** Recoverable UI drafts are private and never change the committed model revision. */
export function createStudioDrafts(options: ClientOptions = {}): StudioDrafts {
  let queue: Promise<unknown> = Promise.resolve();
  function transact<T>(operation: (drafts: Record<string, unknown>) => T): Promise<T> {
    const pendingOperation = queue.then(async () => {
      const db = await openDB(options.databaseName ?? 'epsm-studio-demo-v1', 1, { upgrade(database) { if (!database.objectStoreNames.contains('workspace')) database.createObjectStore('workspace'); } });
      try {
        const tx = db.transaction('workspace', 'readwrite');
        const state = await tx.store.get('state') as Workspace | undefined;
        if (!state || !accounts.some(account => account.id === state.sessionId)) throw new StudioError('AUTH_REQUIRED', 'Sign in to recover a private draft.');
        state.drafts ??= {};
        const drafts = state.drafts[state.sessionId!] ??= {};
        const result = operation(drafts);
        await tx.store.put(state, 'state');
        await tx.done;
        return copy(result);
      } finally { db.close(); }
    });
    queue = pendingOperation.catch(() => undefined);
    return pendingOperation;
  }
  return {
    get: <T,>(key: string) => transact(drafts => copy(drafts[key] ?? null) as T | null),
    set: <T,>(key: string, value: T) => transact(drafts => { drafts[key] = copy(value); }),
    remove: (key: string) => transact(drafts => { delete drafts[key]; }),
  };
}
export const studioDrafts = studioClient.drafts;
