// SPDX-License-Identifier: MIT
import { openDB } from 'idb';
import { loadDataCatalogue } from './dataCatalogue';
import type { Account, CatalogueItem, DraftPatch, Project, RenovationPackage, Settings, StudioClient } from '../domain/types';
import { validateArchetypeSpecs } from '../domain/archetypeSpecs';
import { accounts, catalogue, defaultSettings, sample, seedProjects, weather } from './fixtures';
import { catalogueCarbonPreview, catalogueLayerPreview, catalogueValidationErrors } from './catalogueCarbon';
import { createJourneyClient } from './journeyClient';
import { createNotebookAdapter } from '../notebook/adapter';

export class StudioError extends Error {
  constructor(public code: 'AUTH_REQUIRED' | 'NOT_FOUND' | 'REVISION_CONFLICT' | 'INVALID_INPUT' | 'BUSY', message: string) { super(message); this.name = 'StudioError'; }
}
interface Workspace { version: 1 | 2; sessionId: string | null; projects: Project[]; settings: Record<string, Settings>; customPackages: Record<string, RenovationPackage[]>; jobPackages: Record<string, RenovationPackage[]>; catalogueItems: Record<string, CatalogueItem[]>; catalogueTombstones: Record<string, string[]>; drafts: Record<string, Record<string, unknown>>; }
interface ClientOptions { databaseName?: string; now?: () => number; }
const copy = <T,>(value: T): T => structuredClone(value);
function invalid(message: string): never { throw new StudioError('INVALID_INPUT', message); }
const uid = (prefix: string) => `${prefix}-${crypto.randomUUID()}`;
function initialWorkspace(now: number): Workspace {
  const projects = accounts.flatMap(account => seedProjects(account.id, now));
  return { version: 2, sessionId: null, projects, customPackages: {}, jobPackages: {}, catalogueItems: {}, catalogueTombstones: {}, drafts: {}, settings: Object.fromEntries(accounts.map(account => [account.id, copy(defaultSettings)])) };
}

function visibleCatalogue(state: Workspace, ownerId: string, importedRecords: CatalogueItem[] = []): CatalogueItem[] {
  const own = state.catalogueItems[ownerId] ?? [];
  const hidden = new Set(state.catalogueTombstones[ownerId] ?? []);
  const library = [...catalogue, ...importedRecords];
  const records = [
    ...library.map(builtin => builtin.sourceCatalogue?.readOnly ? builtin : own.find(item => item.id === builtin.id) ?? builtin),
    ...own.filter(item => !library.some(builtin => builtin.id === item.id)),
  ].filter(item => item.sourceCatalogue?.readOnly || !hidden.has(item.id)).map(item => {
    if (item.sourceCatalogue?.readOnly) return item;
    const detached = copy(item); delete detached.carbonPreview; delete detached.layers;
    return detached;
  });
  return records.map(item => item.sourceCatalogue?.readOnly ? item : { ...item, layers: catalogueLayerPreview(item, records), carbonPreview: catalogueCarbonPreview(item, records) });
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
  let importedRecords: CatalogueItem[] = [];
  let importedReady: Promise<void> | undefined;
  function withCatalogue<T>(operation: (state: Workspace) => T): Promise<T> {
    importedReady ??= loadDataCatalogue().then(records => { importedRecords = records; }).catch(error => { importedReady = undefined; throw error; });
    return importedReady.then(() => transact(operation));
  }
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
        state.customPackages ??= {}; state.jobPackages ??= {}; state.catalogueItems ??= {}; state.catalogueTombstones ??= {}; state.drafts ??= {};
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
  function saveCatalogue(state: Workspace, input: CatalogueItem, id?: string, trustedDuplicate = false): CatalogueItem {
    const account = owner(state);
    const records = visibleCatalogue(state, account.id, importedRecords);
    const current = id ? records.find(item => item.id === id) ?? state.catalogueItems[account.id]?.find(item => item.id === id) ?? catalogue.find(item => item.id === id) : undefined;
    if (id && !current) throw new StudioError('NOT_FOUND', 'Catalogue definition not found in your workspace.');
    if (current?.sourceCatalogue?.readOnly || input.sourceCatalogue?.readOnly) invalid('Pinned Data catalogue records are read-only. Duplicate a record to create a private browser definition.');
    if (!id && input.sourceCatalogue && !trustedDuplicate) invalid('Pinned source provenance can only be established by duplicating a catalogue record.');
    if (input.kind === 'renovation' || current?.kind === 'renovation') invalid('These earlier demonstration measures are read-only. Author material-backed alternatives inside a study.');
    if (current && current.kind !== input.kind) invalid('A saved definition cannot change kind. Create a new definition instead.');
    if (current && input.revision !== undefined && input.revision !== (current.revision ?? 1)) throw new StudioError('REVISION_CONFLICT', 'This catalogue definition changed in another view. Reload it before saving.');
    if (input.buildingSpecs !== undefined) {
      if (input.kind !== 'archetype') invalid('Building specifications belong only to archetype definitions.');
      const specIssues = validateArchetypeSpecs(input.buildingSpecs);
      if (specIssues.length) invalid(specIssues.map(issue => `${issue.field}: ${issue.message}`).join(' '));
    }
    const result: CatalogueItem = { ...copy(input), id: id ?? uid('catalogue'), name: input.name.trim(), ownerId: account.id, revision: current ? (current.revision ?? 1) + 1 : 1, isBuiltin: false, status: id && catalogue.some(item => item.id === id) ? 'override' : 'draft', updatedAt: new Date(now()).toISOString() };
    // Source attribution is established by the duplicate operation, never form edits.
    if (current?.sourceCatalogue) result.sourceCatalogue = copy(current.sourceCatalogue);
    else if (id && result.sourceCatalogue) invalid('Source provenance cannot be attached to an existing workspace definition.');
    delete result.carbonPreview; delete result.layers;
    if (result.buildingSpecs === undefined) delete result.buildingSpecs;
    if (result.references) result.references = [...result.references].sort((a, b) => a.position - b.position);
    const updated = [...records.filter(item => item.id !== result.id), result];
    const errors = catalogueValidationErrors(result, updated);
    if (errors.length) invalid(errors.join(' '));
    const own = state.catalogueItems[account.id] ??= [];
    const index = own.findIndex(item => item.id === result.id);
    if (index < 0) own.push(result); else own[index] = result;
    state.catalogueTombstones[account.id] = (state.catalogueTombstones[account.id] ?? []).filter(itemId => itemId !== result.id);
    return visibleCatalogue(state, account.id, importedRecords).find(item => item.id === result.id)!;
  }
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
    resetWorkspace: () => transact(state => { const account = owner(state); const fresh = initialWorkspace(now()); for (const project of state.projects.filter(item => item.ownerId === account.id)) for (const study of project.studies) delete state.jobPackages[study.id]; state.projects = [...state.projects.filter(project => project.ownerId !== account.id), ...fresh.projects.filter(project => project.ownerId === account.id)]; state.settings[account.id] = copy(defaultSettings); state.customPackages[account.id] = []; state.catalogueItems[account.id] = []; state.catalogueTombstones[account.id] = []; state.drafts[account.id] = {}; }),
    listProjects: () => transact(state => state.projects.filter(project => project.ownerId === owner(state).id).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))),
    getProject: id => transact(state => projectFor(state, id)),
    createProject: input => transact(state => { const account = owner(state); if (!input.name.trim()) invalid('Give your project a name.'); if (!['custom', 'map'].includes(input.route) || !['hypothetical', 'actual'].includes(input.siteType)) invalid('Choose a supported project route and site type.'); const stamp = new Date(now()).toISOString(); const project: Project = { id: uid('project'), ownerId: account.id, name: input.name.trim(), description: input.description ?? '', route: input.route, siteType: input.siteType, createdAt: stamp, updatedAt: stamp, revision: 1, location: copy(input.location ?? null), contextPreset: input.contextPreset ?? 'none', targetBoundary: copy(input.targetBoundary ?? null), contextBoundary: copy(input.contextBoundary ?? null), buildings: copy(input.buildings ?? []), contextBuildings: copy(input.contextBuildings ?? []), baselines: [], studies: [] }; state.projects.push(project); return project; }),
    updateProject: (id: string, patch: DraftPatch, expectedRevision: number) => transact(state => { const project = projectFor(state, id); if (project.revision !== expectedRevision) throw new StudioError('REVISION_CONFLICT', 'This draft changed in another view. Reload it before saving.'); if (patch.name !== undefined && !patch.name.trim()) invalid('Give your project a name.'); if ((patch.route !== undefined && !['custom', 'map'].includes(patch.route)) || (patch.siteType !== undefined && !['hypothetical', 'actual'].includes(patch.siteType))) invalid('Choose a supported project route and site type.'); const allowed: DraftPatch = {}; for (const key of ['name', 'description', 'route', 'siteType', 'location', 'contextPreset', 'targetBoundary', 'contextBoundary', 'buildings', 'contextBuildings'] as const) if (key in patch) Object.assign(allowed, { [key]: copy(patch[key]) }); const changesInputs = (['route', 'siteType', 'location', 'contextPreset', 'targetBoundary', 'contextBoundary', 'buildings', 'contextBuildings'] as const).some(key => key in allowed && JSON.stringify(project[key]) !== JSON.stringify(allowed[key])); Object.assign(project, allowed); if (changesInputs) project.revision++; touch(project); return project; }),
    deleteProject: id => transact(state => { const project = projectFor(state, id); for (const study of project.studies) delete state.jobPackages[study.id]; clearProjectDrafts(state, project.ownerId, project.id); state.projects = state.projects.filter(item => item.id !== id); }),
    duplicateProject: id => transact(state => { const source = projectFor(state, id); const stamp = new Date(now()).toISOString(); const project: Project = { ...copy(source), id: uid('project'), ownerId: owner(state).id, name: `${source.name} · copy`, createdAt: stamp, updatedAt: stamp, revision: 1, baselines: [], studies: [], journeyStudies: [] }; state.projects.push(project); return project; }),
    getCatalogue: () => withCatalogue(state => visibleCatalogue(state, owner(state).id, importedRecords)),
    saveCatalogueItem: (input, id) => withCatalogue(state => saveCatalogue(state, input, id)),
    duplicateCatalogueItem: id => withCatalogue(state => { const account = owner(state); const source = visibleCatalogue(state, account.id, importedRecords).find(item => item.id === id); if (!source) throw new StudioError('NOT_FOUND', 'Catalogue definition not found in your workspace.'); const duplicate = { ...copy(source), name: `${source.name} · copy`, revision: undefined }; if (duplicate.sourceCatalogue) duplicate.sourceCatalogue = { ...duplicate.sourceCatalogue, readOnly: false, baseRevision: source.sourceCatalogue!.revision, baseContentHash: source.sourceCatalogue!.contentHash }; return saveCatalogue(state, duplicate, undefined, true); }),
    deleteCatalogueItem: id => withCatalogue(state => { const account = owner(state); const records = visibleCatalogue(state, account.id, importedRecords); const target = records.find(item => item.id === id); if (!target) throw new StudioError('NOT_FOUND', 'Catalogue definition not found in your workspace.'); if (target.sourceCatalogue?.readOnly) invalid('Pinned Data catalogue records are read-only. Private copies can be removed from your browser workspace.'); if (target.kind === 'renovation') invalid('Renovation measures remain the shared demo catalogue.'); const parents = records.filter(item => item.id !== id && (item.references?.some(reference => reference.id === id) || item.materialSlots?.some(slot => slot.materialId === id))); if (parents.length) throw new StudioError('BUSY', `This definition is referenced by ${parents.map(item => item.name).join(', ')}. Edit those records first; nothing has been deleted.`); state.catalogueItems[account.id] = (state.catalogueItems[account.id] ?? []).filter(item => item.id !== id); if (catalogue.some(item => item.id === id)) state.catalogueTombstones[account.id] = [...new Set([...(state.catalogueTombstones[account.id] ?? []), id])]; }),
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
