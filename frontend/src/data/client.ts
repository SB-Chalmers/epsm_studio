// SPDX-License-Identifier: MIT
import { openDB } from 'idb';
import type { Account, DraftPatch, Project, Settings, StudioClient } from '../domain/types';
import { loadDataCatalogue } from './epsmData';
import { accounts, defaultSettings, sample, seedProjects } from './fixtures';
import { createHttpStudioClient } from './httpClient';

export { StudioError } from './errors';
import { StudioError } from './errors';
interface Workspace { version: 1; sessionId: string | null; projects: Project[]; settings: Record<string, Settings>; drafts: Record<string, Record<string, unknown>>; }
interface ClientOptions { databaseName?: string; now?: () => number; }
const copy = <T,>(value: T): T => structuredClone(value);
function invalid(message: string): never { throw new StudioError('INVALID_INPUT', message); }
const uid = (prefix: string) => `${prefix}-${crypto.randomUUID()}`;
function initialWorkspace(now: number): Workspace {
  return { version: 1, sessionId: null, projects: accounts.flatMap(account => seedProjects(account.id, now)), drafts: {}, settings: Object.fromEntries(accounts.map(account => [account.id, copy(defaultSettings)])) };
}
/**
 * Workspaces saved before the simulated runs were removed still open: their
 * made-up runs, studies, packages and evaluation defaults are dropped.
 */
function upgradeWorkspace(state: Workspace & Record<string, unknown>): Workspace {
  delete state.customPackages; delete state.jobPackages;
  state.drafts ??= {};
  for (const project of state.projects as (Project & Record<string, unknown>)[]) { delete project.baselines; delete project.studies; }
  for (const [id, settings] of Object.entries(state.settings ?? {})) state.settings[id] = { density: settings.density === 'compact' ? 'compact' : 'comfortable', reducedMotion: Boolean(settings.reducedMotion) };
  return state;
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
        if (state.version !== 1) throw new Error('This demo workspace uses an unsupported version. Clear site data to reset it.');
        upgradeWorkspace(state as Workspace & Record<string, unknown>);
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
  function touch(project: Project) { project.updatedAt = new Date(now()).toISOString(); }
  return {
    kind: 'demo',
    signInUrl: async () => null,
    getSession: () => transact(state => accounts.find(account => account.id === state.sessionId) ?? null),
    drafts: createStudioDrafts(options),
    getAccounts: () => transact(() => accounts),
    signInDemo: (accountId = accounts[0].id) => transact(state => { const account = accounts.find(item => item.id === accountId); if (!account) invalid('Choose an available demo account.'); state.sessionId = account.id; return account; }),
    signOut: () => transact(state => { state.sessionId = null; }),
    getSettings: () => transact(state => state.settings[owner(state).id]),
    updateSettings: patch => transact(state => { const account = owner(state); const next = { ...state.settings[account.id], ...copy(patch) }; if (!['comfortable', 'compact'].includes(next.density) || typeof next.reducedMotion !== 'boolean') invalid('Choose supported account settings.'); state.settings[account.id] = next; return next; }),
    resetWorkspace: () => transact(state => { const account = owner(state); const fresh = initialWorkspace(now()); state.projects = [...state.projects.filter(project => project.ownerId !== account.id), ...fresh.projects.filter(project => project.ownerId === account.id)]; state.settings[account.id] = copy(defaultSettings); state.drafts[account.id] = {}; }),
    listProjects: () => transact(state => state.projects.filter(project => project.ownerId === owner(state).id).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))),
    getProject: id => transact(state => projectFor(state, id)),
    createProject: input => transact(state => { const account = owner(state); if (!input.name.trim()) invalid('Give your project a name.'); const stamp = new Date(now()).toISOString(); const project: Project = { id: uid('project'), ownerId: account.id, name: input.name.trim(), description: input.description ?? '', route: input.route, siteType: input.siteType, createdAt: stamp, updatedAt: stamp, revision: 1, location: copy(input.location ?? sample.location), municipalityCode: input.municipalityCode ?? '', contextPreset: input.contextPreset ?? 'none', targetBoundary: copy(input.targetBoundary ?? null), contextBoundary: copy(input.contextBoundary ?? null), buildings: copy(input.buildings ?? []), contextBuildings: copy(input.contextBuildings ?? []) }; state.projects.push(project); return project; }),
    updateProject: (id: string, patch: DraftPatch, expectedRevision: number) => transact(state => { const project = projectFor(state, id); if (project.revision !== expectedRevision) throw new StudioError('REVISION_CONFLICT', 'This draft changed in another view. Reload it before saving.'); if (patch.name !== undefined && !patch.name.trim()) invalid('Give your project a name.'); const allowed: DraftPatch = {}; for (const key of ['name', 'description', 'location', 'municipalityCode', 'contextPreset', 'targetBoundary', 'contextBoundary', 'buildings', 'contextBuildings'] as const) if (key in patch) Object.assign(allowed, { [key]: copy(patch[key]) }); Object.assign(project, allowed); if ('municipalityCode' in patch) project.municipalitySource = 'user'; project.revision++; touch(project); return project; }),
    deleteProject: id => transact(state => { projectFor(state, id); state.projects = state.projects.filter(item => item.id !== id); }),
    getCatalogue: async () => structuredClone((await loadDataCatalogue()).items),
    hasBuildingData: async () => false,
    findBuildings: null,
    getSampleBuildings: () => transact(() => sample),
  };
}
/** Server builds set VITE_STUDIO_API=server; every other build is the browser demo. */
export const serverMode = import.meta.env.VITE_STUDIO_API === 'server';
export const studioClient: StudioClient = serverMode ? createHttpStudioClient() : createStudioClient();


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
