// SPDX-License-Identifier: MIT
/**
 * The Studio client for a server build: the same `StudioClient` boundary as the
 * browser demo, backed by the Studio backend's JSON API. Projects, studies and
 * settings live on the server. Unsaved form drafts stay in this browser, kept
 * apart per signed-in account.
 */
import type { Account, DraftPatch, Project, ProjectInput, Settings, StudioClient } from '../domain/types';
import type { SavedStudy, StudyStore } from '../study/store';
import { recipeDocument } from '../study/store';
import { loadDataCatalogue } from './epsmData';
import { sample } from './fixtures';
import type { LakeBuilding } from './lake';
import { StudioError } from './errors';

type Fetch = typeof fetch;
interface HttpOptions { base?: string; fetch?: Fetch; storage?: Storage; }

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

function cookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.split('; ').find(part => part.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : null;
}

export function createHttp(options: HttpOptions = {}) {
  const base = options.base ?? '/api';
  const request = options.fetch ?? ((...args: Parameters<Fetch>) => fetch(...args));
  let token: string | null = null;
  async function csrf(): Promise<string> {
    token ??= cookie('csrftoken');
    if (!token) token = ((await (await request(`${base}/csrf`, { credentials: 'same-origin' })).json()) as { csrfToken: string }).csrfToken;
    return token;
  }
  return async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (!SAFE.has(method)) headers['X-CSRFToken'] = await csrf();
    const response = await request(`${base}${path}`, { method, headers, credentials: 'same-origin', body: body === undefined ? undefined : JSON.stringify(body) });
    if (response.status === 204) return undefined as T;
    const data = await response.json().catch(() => null) as { code?: StudioError['code']; message?: string } | null;
    if (!response.ok) {
      if (response.status === 403 && method !== 'GET') token = null;
      const code = data?.code ?? (response.status === 401 ? 'AUTH_REQUIRED' : response.status === 404 ? 'NOT_FOUND' : response.status === 409 ? 'REVISION_CONFLICT' : 'INVALID_INPUT');
      throw new StudioError(code, data?.message ?? 'Studio could not reach the server. Try again in a moment.');
    }
    if (method !== 'GET') token = cookie('csrftoken') ?? token;
    return data as T;
  };
}

/** Unsaved form drafts in this browser, one namespace per account. */
function accountDrafts(storage: Storage | undefined, account: () => Promise<Account | null>): StudioClient['drafts'] {
  async function key(name: string) {
    const user = await account();
    if (!user) throw new StudioError('AUTH_REQUIRED', 'Sign in to recover a private draft.');
    return `epsm-studio:draft:${user.id}:${name}`;
  }
  const store = () => storage ?? globalThis.localStorage;
  return {
    async get<T>(name: string) { const value = store().getItem(await key(name)); return value === null ? null : JSON.parse(value) as T; },
    async set<T>(name: string, value: T) { store().setItem(await key(name), JSON.stringify(value)); },
    async remove(name: string) { store().removeItem(await key(name)); },
  };
}

export function createHttpStudioClient(options: HttpOptions = {}): StudioClient {
  const call = createHttp(options);
  let session: Promise<Account | null> | null = null;
  const getSession = () => (session ??= call<Account | null>('GET', '/session').catch(error => { session = null; throw error; }));
  const forget = () => { session = null; };
  return {
    kind: 'server',
    drafts: accountDrafts(options.storage, getSession),
    signInUrl: async (next = '/home') => {
      const options = await call<{ saml: string | null; development: boolean }>('GET', '/sign-in');
      return options.saml ? `${options.saml}?next=${encodeURIComponent(next)}` : null;
    },
    getSession: () => { forget(); return getSession(); },
    getAccounts: () => call<Account[]>('GET', '/dev/accounts').catch(() => []),
    signInDemo: async (accountId = 'demo-alex') => { forget(); return call<Account>('POST', '/dev/sign-in', { accountId }); },
    signOut: async () => { forget(); await call('POST', '/session/sign-out'); },
    getSettings: () => call<Settings>('GET', '/settings'),
    updateSettings: patch => call<Settings>('PATCH', '/settings', patch),
    resetWorkspace: async () => { throw new StudioError('INVALID_INPUT', 'Resetting is only for the browser demo.'); },
    listProjects: () => call<Project[]>('GET', '/projects'),
    getProject: id => call<Project>('GET', `/projects/${encodeURIComponent(id)}`),
    createProject: (input: ProjectInput) => call<Project>('POST', '/projects', input),
    updateProject: (id: string, patch: DraftPatch, expectedRevision: number) => call<Project>('PATCH', `/projects/${encodeURIComponent(id)}`, { ...patch, expectedRevision }),
    deleteProject: async id => { await call('DELETE', `/projects/${encodeURIComponent(id)}`); },
    getCatalogue: async () => structuredClone((await loadDataCatalogue()).items),
    hasBuildingData: async () => (await call<{ available: boolean }>('GET', '/buildings/source')).available,
    findBuildings: async ([west, south, east, north]) => (await call<{ buildings: LakeBuilding[] }>('GET', `/buildings?west=${west}&south=${south}&east=${east}&north=${north}`)).buildings,
    getSampleBuildings: async () => structuredClone(sample),
  };
}

/** Saved studies on the server, one record per study. */
export function createHttpStudyStore(options: HttpOptions = {}): StudyStore {
  const call = createHttp(options);
  const path = (projectId: string, studyId?: string) => `/projects/${encodeURIComponent(projectId)}/studies${studyId ? `/${encodeURIComponent(studyId)}` : ''}`;
  return {
    list: projectId => call<SavedStudy[]>('GET', path(projectId)),
    get: (projectId, studyId) => call<SavedStudy>('GET', path(projectId, studyId)),
    create: (projectId, recipeId) => call<SavedStudy>('POST', path(projectId), { recipeId, document: recipeDocument(recipeId) }),
    save: study => call<SavedStudy>('PUT', path(study.projectId, study.id), { document: study.document }),
    remove: async (projectId, studyId) => { await call('DELETE', path(projectId, studyId)); },
  };
}
