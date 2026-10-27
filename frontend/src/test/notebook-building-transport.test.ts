// SPDX-License-Identifier: MIT
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BuildingAuthoringRequest } from '../notebook/buildingAuthoring';

interface PendingFetch {
  input: Record<string, unknown>;
  resolve: (response: Response) => void;
  reject: (reason: Error) => void;
  complete: boolean;
}
function ownerResponse(id: string, overrides: Record<string, unknown> = {}): Response {
  return new Response(JSON.stringify({
    ok: true, format: 'epsm-studio-building-authoring/1', subject: { id },
    scene: { schema: 'epsm.scene/1', units: 'm', up_axis: 'Z', objects: [], report: {}, diagnostics: {}, preparation: null, internal_mass: {} },
    request: null, qualifications: [], summary: {}, owner: {}, ...overrides,
  }), { status: 200, headers: { 'Content-Type': 'application/json' } });
}
const inspect = (id: string) => ({ operation: 'inspect' as const, subject: { id } });
const author = (id: string): BuildingAuthoringRequest => ({ id, shape: 'rectangle', dimensions: { lengthM: 20, widthM: 12, storeys: 3, floorHeightM: 2.8, orientationDeg: 0 }, roof: { shape: 'flat' } });
const identity = (request: PendingFetch) => String(request.input.id ?? (request.input.subject as Record<string, unknown>)?.id);

describe('notebook building owner transport scheduling', () => {
  let requestOwnerBuilding: typeof import('../notebook/buildingAuthoring')['requestOwnerBuilding'];
  let pending: PendingFetch[];
  let maximumActive: number;
  let active: number;
  let fetchMock: ReturnType<typeof vi.fn>;
  const complete = (request: PendingFetch, response = ownerResponse(identity(request))) => { request.complete = true; active -= 1; request.resolve(response); };

  beforeEach(async () => {
    // Each test gets a fresh module-scoped queue; requests remain pending until
    // explicitly released so concurrency and ordering are observable at fetch.
    vi.resetModules();
    pending = []; active = 0; maximumActive = 0;
    fetchMock = vi.fn((_url: string, init: RequestInit) => new Promise<Response>((resolve, reject) => {
      active += 1; maximumActive = Math.max(maximumActive, active);
      pending.push({ input: JSON.parse(String(init.body)) as Record<string, unknown>, resolve, reject, complete: false });
    }));
    vi.stubGlobal('fetch', fetchMock);
    ({ requestOwnerBuilding } = await import('../notebook/buildingAuthoring'));
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('runs at most two owner calls while draining a longer queue', async () => {
    const jobs = Array.from({ length: 6 }, (_, index) => requestOwnerBuilding(inspect(`building-${index}`)));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    for (let count = 2; count < jobs.length; count += 1) {
      complete(pending.find(request => !request.complete)!);
      await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(count + 1));
      expect(active).toBeLessThanOrEqual(2);
    }
    pending.filter(request => !request.complete).forEach(request => complete(request));
    await expect(Promise.all(jobs)).resolves.toHaveLength(6);
    expect(maximumActive).toBe(2);
    expect(pending.map(identity)).toEqual(Array.from({ length: 6 }, (_, index) => `building-${index}`));
  });

  it('starts active authoring ahead of queued card inspections without interrupting running calls', async () => {
    const jobs = [requestOwnerBuilding(inspect('running-a')), requestOwnerBuilding(inspect('running-b')), requestOwnerBuilding(inspect('queued-c')), requestOwnerBuilding(inspect('queued-d')), requestOwnerBuilding(author('student-edit'))];
    expect(pending.map(identity)).toEqual(['running-a', 'running-b']);
    complete(pending[0]);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    expect(identity(pending[2])).toBe('student-edit');
    complete(pending[1]);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(4));
    expect(identity(pending[3])).toBe('queued-c');
    complete(pending[2]);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(5));
    expect(identity(pending[4])).toBe('queued-d');
    pending.filter(request => !request.complete).forEach(request => complete(request));
    await Promise.all(jobs);
    expect(maximumActive).toBe(2);
  });

  it('never sends an abandoned queued form to fetch and continues with the next inspection', async () => {
    const first = requestOwnerBuilding(inspect('running-a')), second = requestOwnerBuilding(inspect('running-b'));
    const controller = new AbortController();
    const cancelled = requestOwnerBuilding(author('abandoned-edit'), controller.signal);
    const rejected = expect(cancelled).rejects.toMatchObject({ name: 'AbortError' });
    const next = requestOwnerBuilding(inspect('still-needed'));
    controller.abort();
    await rejected;
    expect(fetchMock).toHaveBeenCalledTimes(2);
    complete(pending[0]);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    expect(pending.map(identity)).toEqual(['running-a', 'running-b', 'still-needed']);
    pending.filter(request => !request.complete).forEach(request => complete(request));
    await Promise.all([first, second, next]);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it.each([
    ['network', 'Transport offline'],
    ['owner rejection', 'Unsupported roof'],
    ['invalid JSON', 'local building authoring service is unavailable'],
    ['JSON null', 'invalid response. Your applied building is unchanged'],
    ['unsupported owner format', 'incomplete owner response'],
    ['unsupported scene schema', 'incomplete owner response'],
  ] as const)('releases a slot after %s so queued geometry can proceed', async (failure, message) => {
    const failed = requestOwnerBuilding(inspect('failed'));
    const failureCheck = expect(failed).rejects.toThrow(message);
    const other = requestOwnerBuilding(inspect('running'));
    const next = requestOwnerBuilding(inspect('queued'));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    if (failure === 'network') { pending[0].complete = true; active -= 1; pending[0].reject(new Error('Transport offline')); }
    else if (failure === 'owner rejection') complete(pending[0], new Response(JSON.stringify({ ok: false, error: 'Unsupported roof' }), { status: 422 }));
    else if (failure === 'JSON null') complete(pending[0], new Response('null', { status: 200 }));
    else if (failure === 'unsupported owner format') complete(pending[0], ownerResponse('failed', { format: 'unsupported-format/99' }));
    else if (failure === 'unsupported scene schema') complete(pending[0], ownerResponse('failed', { scene: { schema: 'epsm.scene/99' } }));
    else complete(pending[0], new Response('not JSON', { status: 503 }));
    await failureCheck;
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    expect(identity(pending[2])).toBe('queued');
    pending.filter(request => !request.complete).forEach(request => complete(request));
    await Promise.all([other, next]);
    expect(maximumActive).toBe(2);
  });
});
