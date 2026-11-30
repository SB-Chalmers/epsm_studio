// SPDX-License-Identifier: MIT
import type { IncomingMessage, ServerResponse } from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';

const MAX_REQUEST_BYTES = 2 * 1024 * 1024;
const MAX_RESPONSE_BYTES = 12 * 1024 * 1024;
const MAX_STDERR_CHARACTERS = 4096;

function isLocalRequest(req: IncomingMessage): boolean {
  if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '')) return false;
  try {
    const host = new URL(`http://${req.headers.host ?? ''}`);
    if (!['127.0.0.1', 'localhost', '[::1]'].includes(host.hostname)) return false;
    if (!req.headers.origin) return true;
    const origin = new URL(req.headers.origin);
    return ['http:', 'https:'].includes(origin.protocol) && origin.host === host.host;
  } catch {
    return false;
  }
}

/** Loopback prototype bridge: fixed local script + JSON data, no shell commands. */
export function notebookBuildingService(): Plugin {
  let running = 0;
  const handle = async (req: IncomingMessage, res: ServerResponse) => {
    const send = (status: number, value: unknown) => {
      if (res.destroyed || res.writableEnded) return;
      res.statusCode = status;
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Cache-Control', 'no-store');
      res.end(JSON.stringify(value));
    };
    if (req.method !== 'POST') {
      send(405, { ok: false, error: 'Use the building authoring form to request owner geometry.' });
      return;
    }
    if (!isLocalRequest(req)) {
      send(403, { ok: false, error: 'The prototype authoring endpoint accepts local requests from this Studio origin only.' });
      return;
    }
    if (String(req.headers['content-type']).split(';')[0].trim().toLowerCase() !== 'application/json') {
      send(415, { ok: false, error: 'The authoring request must be JSON.' });
      return;
    }
    const python = process.env.EPSM_STUDIO_OWNER_PYTHON;
    if (!python) {
      send(503, { ok: false, error: 'Building authoring requires the compatible local owner environment. Start Studio with EPSM_STUDIO_OWNER_PYTHON set. Existing buildings and source templates are retained.' });
      return;
    }
    const busy = () => send(429, { ok: false, error: 'The geometry owner is handling another preview. Retry this preview in a moment.' });
    if (running >= 3) { busy(); return; }
    const chunks: Buffer[] = [];
    let bytes = 0;
    let text = '';
    try {
      for await (const chunk of req) {
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        bytes += buffer.byteLength;
        if (bytes > MAX_REQUEST_BYTES) {
          send(413, { ok: false, error: 'The building request exceeds the prototype limit.' });
          return;
        }
        chunks.push(buffer);
      }
      text = Buffer.concat(chunks).toString('utf8');
      const input: unknown = JSON.parse(text);
      if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Expected a request object');
    } catch {
      send(400, { ok: false, error: 'Incomplete building request.' });
      return;
    }
    // Body reads can overlap. Reserve a process slot after the complete request,
    // otherwise several readers can pass the first limit while it is empty.
    if (running >= 3) { busy(); return; }
    if (res.destroyed || res.writableEnded) return;
    running += 1;
    const script = fileURLToPath(new URL('../scripts/notebook-building-author.py', import.meta.url));
    const child = spawn(python, ['-I', script], {
      stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' },
    });
    let out = '';
    let err = '';
    let outputBytes = 0;
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      running -= 1;
      clearTimeout(timer);
    };
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      finish();
      send(504, { ok: false, error: 'The owner geometry preview took too long. Your applied building is unchanged.' });
    }, 20000);
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      if (finished) return;
      outputBytes += Buffer.byteLength(chunk);
      if (outputBytes > MAX_RESPONSE_BYTES) {
        child.kill('SIGKILL');
        finish();
        send(502, { ok: false, error: 'The owner geometry preview exceeded the prototype size limit. Your applied building is unchanged.' });
        return;
      }
      out += chunk;
    });
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk: string) => { if (!finished) err = (err + chunk).slice(-MAX_STDERR_CHARACTERS); });
    child.on('error', () => {
      if (finished) return;
      finish();
      send(503, { ok: false, error: 'The configured owner interpreter could not start. Existing building definitions are retained.' });
    });
    child.on('close', code => {
      if (finished) return;
      finish();
      try {
        const result: unknown = JSON.parse(out);
        if (!result || typeof result !== 'object' || Array.isArray(result)) throw new Error('Incomplete owner response');
        send((result as { ok?: unknown }).ok === true && code === 0 ? 200 : 422, result);
      } catch {
        send(502, { ok: false, error: 'The geometry owner could not return a complete preview.', detail: err.slice(-400) });
      }
    });
    res.on('close', () => {
      if (finished) return;
      child.kill('SIGKILL');
      finish();
    });
    child.stdin.on('error', () => undefined);
    child.stdin.end(text);
  };
  return {
    name: 'local-owner-building-authoring',
    configureServer(server) {
      server.middlewares.use('/__notebook/building-author', (req, res) => { void handle(req, res); });
    },
    configurePreviewServer(server) {
      server.middlewares.use('/__notebook/building-author', (req, res) => { void handle(req, res); });
    },
  };
}
