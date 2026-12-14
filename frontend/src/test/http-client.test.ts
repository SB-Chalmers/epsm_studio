// SPDX-License-Identifier: MIT
import { describe, expect, it } from 'vitest';
import { createHttpStudioClient, createHttpStudyStore } from '../data/httpClient';
import { StudioError } from '../data/errors';

type Call = { url: string; method: string; headers: Record<string, string>; body?: string };

function fakeServer(routes: Record<string, (call: Call) => [number, unknown]>) {
  const calls: Call[] = [];
  const fetch = (async (url: string, init: RequestInit = {}) => {
    const call = { url, method: init.method ?? 'GET', headers: (init.headers ?? {}) as Record<string, string>, body: init.body as string | undefined };
    calls.push(call);
    const route = routes[`${call.method} ${url}`];
    const [status, body] = route ? route(call) : [404, { code: 'NOT_FOUND', message: 'No such page.' }];
    return new Response(status === 204 ? null : JSON.stringify(body), { status });
  }) as typeof globalThis.fetch;
  return { fetch, calls };
}

const memory = () => { const data = new Map<string, string>(); return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) } as unknown as Storage; };
const alex = { id: 'u1', name: 'Alex Lind', email: 'alex@example.org', role: 'Researcher' };

describe('server Studio client', () => {
  it('sends the CSRF token on writes and the expected revision on updates', async () => {
    const server = fakeServer({
      'GET /api/csrf': () => [200, { csrfToken: 'tok' }],
      'PATCH /api/projects/p%201': call => [200, { id: 'p 1', ...JSON.parse(call.body!) }],
    });
    const client = createHttpStudioClient({ fetch: server.fetch });
    const project = await client.updateProject('p 1', { name: 'New name' }, 3);
    expect(project).toMatchObject({ name: 'New name', expectedRevision: 3 });
    const patch = server.calls.find(c => c.method === 'PATCH')!;
    expect(patch.headers['X-CSRFToken']).toBe('tok');
    expect(client.kind).toBe('server');
  });

  it('turns server errors into Studio errors with the server message', async () => {
    const server = fakeServer({
      'GET /api/projects': () => [401, { code: 'AUTH_REQUIRED', message: 'Sign in to continue.' }],
      'GET /api/csrf': () => [200, { csrfToken: 'tok' }],
      'PATCH /api/projects/p1': () => [409, { code: 'REVISION_CONFLICT', message: 'Someone saved first.' }],
    });
    const client = createHttpStudioClient({ fetch: server.fetch });
    await expect(client.listProjects()).rejects.toMatchObject({ code: 'AUTH_REQUIRED', message: 'Sign in to continue.' });
    const error = await client.updateProject('p1', {}, 1).catch(e => e);
    expect(error).toBeInstanceOf(StudioError);
    expect(error.code).toBe('REVISION_CONFLICT');
  });

  it('keeps drafts apart per signed-in account', async () => {
    let user: typeof alex | null = alex;
    const server = fakeServer({ 'GET /api/session': () => [200, user] });
    const storage = memory();
    const client = createHttpStudioClient({ fetch: server.fetch, storage });
    await client.drafts.set('new-project', { name: 'Draft' });
    expect(await client.drafts.get('new-project')).toEqual({ name: 'Draft' });
    user = { ...alex, id: 'u2' };
    await client.getSession();
    expect(await client.drafts.get('new-project')).toBeNull();
  });

  it('sends the browser to SAML sign-in when the server offers it', async () => {
    const saml = createHttpStudioClient({ fetch: fakeServer({ 'GET /api/sign-in': () => [200, { saml: '/saml2/login/', development: false }] }).fetch });
    expect(await saml.signInUrl('/home')).toBe('/saml2/login/?next=%2Fhome');
    const dev = createHttpStudioClient({ fetch: fakeServer({ 'GET /api/sign-in': () => [200, { saml: null, development: true }] }).fetch });
    expect(await dev.signInUrl()).toBeNull();
  });

  it('refuses to reset a server workspace', async () => {
    await expect(createHttpStudioClient({ fetch: fakeServer({}).fetch }).resetWorkspace()).rejects.toBeInstanceOf(StudioError);
  });
});

describe('server study store', () => {
  it('creates a study from the recipe document and saves it back', async () => {
    const server = fakeServer({
      'GET /api/csrf': () => [200, { csrfToken: 'tok' }],
      'POST /api/projects/p1/studies': call => [201, { id: 's1', projectId: 'p1', updatedAt: 'now', ...JSON.parse(call.body!) }],
      'PUT /api/projects/p1/studies/s1': call => [200, { id: 's1', projectId: 'p1', recipeId: 'compare', updatedAt: 'later', ...JSON.parse(call.body!) }],
      'DELETE /api/projects/p1/studies/s1': () => [204, null],
    });
    const store = createHttpStudyStore({ fetch: server.fetch });
    const study = await store.create('p1', 'compare');
    expect(study.document.format).toBe('epsm-study-spec/1');
    const saved = await store.save({ ...study, document: { ...study.document, metadata: { ...study.document.metadata, name: 'Renamed' } } });
    expect(saved.document.metadata.name).toBe('Renamed');
    await store.remove('p1', 's1');
    expect(server.calls.map(c => c.method)).toEqual(['GET', 'POST', 'PUT', 'DELETE']);
  });
});
