// @vitest-environment node
// SPDX-License-Identifier: MIT
import { EventEmitter } from 'node:events';
import { PassThrough, Readable } from 'node:stream';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { notebookBuildingService } from '../../server/notebookBuildingService';

const { spawnMock } = vi.hoisted(() => ({ spawnMock: vi.fn() }));
vi.mock('node:child_process', () => ({ spawn: spawnMock }));

class OwnerProcess extends EventEmitter {
  stdin = new PassThrough();
  stdout = new PassThrough();
  stderr = new PassThrough();
  kill = vi.fn(() => true);
  reply(value: unknown, code = 0) { this.stdout.write(JSON.stringify(value)); this.emit('close', code); }
}
class Response extends EventEmitter {
  statusCode = 200;
  destroyed = false;
  writableEnded = false;
  headers: Record<string, unknown> = {};
  value: unknown;
  private resolve!: () => void;
  completed = new Promise<void>(resolve => { this.resolve = resolve; });
  setHeader(name: string, value: unknown) { this.headers[name] = value; }
  end(text: string) { this.value = JSON.parse(text); this.writableEnded = true; this.resolve(); this.emit('close'); }
}
type Handler = (req: IncomingMessage, res: ServerResponse) => void;
function service(): Handler {
  let handler!: Handler;
  const configure = notebookBuildingService().configureServer;
  if (typeof configure !== 'function') throw new Error('Missing local server hook');
  (configure as (server: unknown) => void)({ middlewares: { use(_path: string, callback: Handler) { handler = callback; } } });
  return handler;
}
function request(handler: Handler, { body = '{}', method = 'POST', origin = 'http://127.0.0.1:4174',
  host = '127.0.0.1:4174', address = '127.0.0.1', contentType = 'application/json' } = {}) {
  const req = Object.assign(Readable.from([Buffer.from(body)]), {
    method, headers: { host, origin, 'content-type': contentType }, socket: { remoteAddress: address },
  }) as unknown as IncomingMessage;
  const res = new Response();
  handler(req, res as unknown as ServerResponse);
  return res;
}

let children: OwnerProcess[];
beforeEach(() => {
  vi.stubEnv('EPSM_STUDIO_OWNER_PYTHON', '/local/compatible-owner/python');
  children = [];
  spawnMock.mockReset().mockImplementation(() => { const child = new OwnerProcess(); children.push(child); return child; });
});
afterEach(() => {
  for (const child of children) child.emit('close', 1);
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe('local owner building service boundary', () => {
  it('rejects malformed or foreign origins, non-loopback callers and DNS-rebinding hosts without starting Python', async () => {
    const handle = service();
    for (const options of [{ origin: 'null' }, { origin: 'http://another.example' }, { address: '192.0.2.1' },
      { host: 'attacker.example:4174', origin: 'http://attacker.example:4174' }]) {
      const res = request(handle, options); await res.completed;
      expect(res.statusCode).toBe(403);
    }
    expect(spawnMock).not.toHaveBeenCalled();
  });

  it('validates method, JSON content, body shape and required owner environment', async () => {
    const handle = service();
    for (const [options, status] of [[{ method: 'GET' }, 405], [{ contentType: 'text/plain' }, 415],
      [{ body: '{' }, 400], [{ body: 'null' }, 400], [{ body: '[]' }, 400],
      [{ body: JSON.stringify({ value: 'x'.repeat(2 * 1024 * 1024) }) }, 413]] as const) {
      const res = request(handle, options); await res.completed;
      expect(res.statusCode).toBe(status);
    }
    vi.stubEnv('EPSM_STUDIO_OWNER_PYTHON', '');
    const absent = request(handle); await absent.completed;
    expect(absent.statusCode).toBe(503);
    expect(spawnMock).not.toHaveBeenCalled();
  });

  it('uses a fixed script and isolated interpreter, returns owner data and releases its slot', async () => {
    const handle = service();
    const body = JSON.stringify({ shape: 'courtyard', name: 'Ångström student model' });
    const res = request(handle, { body, contentType: 'application/json; charset=utf-8' });
    await vi.waitFor(() => expect(children).toHaveLength(1));
    expect(spawnMock.mock.calls[0][0]).toBe('/local/compatible-owner/python');
    expect(spawnMock.mock.calls[0][1]).toEqual(['-I', expect.stringMatching(/\/scripts\/notebook-building-author\.py$/)]);
    expect(spawnMock.mock.calls[0][2]).not.toHaveProperty('shell');
    expect(children[0].stdin.read()?.toString()).toBe(body);
    children[0].reply({ ok: true, owner: { executionOccurred: false } });
    await res.completed;
    expect(res.statusCode).toBe(200);
    expect(res.value).toEqual({ ok: true, owner: { executionOccurred: false } });
    expect(res.headers['Cache-Control']).toBe('no-store');
    expect(children[0].kill).not.toHaveBeenCalled();
  });

  it('bounds concurrent owner processes even when several request bodies arrive together', async () => {
    const handle = service();
    const responses = Array.from({ length: 4 }, () => request(handle));
    await vi.waitFor(() => expect(children).toHaveLength(3));
    await vi.waitFor(() => expect(responses.filter(res => res.writableEnded)).toHaveLength(1));
    expect(responses.find(res => res.writableEnded)?.statusCode).toBe(429);
    children.forEach(child => child.reply({ ok: true }));
    await Promise.all(responses.map(res => res.completed));
    const next = request(handle);
    await vi.waitFor(() => expect(children).toHaveLength(4));
    children[3].reply({ ok: false, error: 'Owner rejected impossible geometry' }, 1);
    await next.completed;
    expect(next.statusCode).toBe(422);
  });

  it('kills oversized previews and disconnected requests without retaining a process slot', async () => {
    const handle = service();
    const large = request(handle);
    await vi.waitFor(() => expect(children).toHaveLength(1));
    children[0].stdout.write('x'.repeat(12 * 1024 * 1024 + 1));
    await large.completed;
    expect(large.statusCode).toBe(502);
    expect(children[0].kill).toHaveBeenCalledWith('SIGKILL');
    const disconnected = request(handle);
    await vi.waitFor(() => expect(children).toHaveLength(2));
    disconnected.destroyed = true; disconnected.emit('close');
    expect(children[1].kill).toHaveBeenCalledWith('SIGKILL');
    const next = request(handle);
    await vi.waitFor(() => expect(children).toHaveLength(3));
    children[2].reply({ ok: true });
    await next.completed;
    expect(next.statusCode).toBe(200);
  });

  it('kills stalled owners after the prototype timeout and ignores their later close event', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const res = request(service());
    await vi.waitFor(() => expect(children).toHaveLength(1));
    await vi.advanceTimersByTimeAsync(20000);
    await res.completed;
    expect(res.statusCode).toBe(504);
    expect(children[0].kill).toHaveBeenCalledWith('SIGKILL');
    children[0].reply({ ok: true });
    expect(res.statusCode).toBe(504);
  });
});
