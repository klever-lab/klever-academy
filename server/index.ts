import { createServer } from 'node:http';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { DatabaseSync } from 'node:sqlite';
import { academyDatabasePath, defaultLibraryFile, initializeDatabase, readLibrary, readTaxonomy } from './db.ts';

const contentTypes: Record<string, string> = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

function send(response: ServerResponse, status: number, body: Buffer | string, headers: Record<string, string> = {}): void {
  response.writeHead(status, { 'Content-Length': Buffer.byteLength(body), ...headers });
  response.end(body);
}

function sendJson(response: ServerResponse, status: number, payload: unknown): void {
  send(response, status, JSON.stringify(payload), {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
}

function staticTarget(distDirectory: string, pathname: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (decoded.includes('\0')) return null;
  const root = resolve(distDirectory);
  const target = resolve(root, `.${decoded.startsWith('/') ? decoded : `/${decoded}`}`);
  return target === root || target.startsWith(`${root}${sep}`) ? target : null;
}

const arenaRepositoryUrl = 'https://github.com/klever-lab/argument-arena';
const kleverOrganizationUrl = 'https://github.com/klever-lab';
const academyPublicUrl = 'https://academy.klever.lol';

function unavailableArenaStats(reason: 'not_configured' | 'unavailable') {
  return {
    available: false,
    reason,
    organization: kleverOrganizationUrl,
    academy: academyPublicUrl,
    repository: arenaRepositoryUrl,
    ready: false,
    updated_at: null,
    counts: null,
    leaderboard: [],
    recent_matches: [],
  };
}

async function fetchArenaJson(arenaUrl: string, path: string): Promise<{ ok: boolean; status: number; data?: Record<string, unknown> }> {
  const base = arenaUrl.trim().replace(/\/+$/, '');
  const response = await fetch(`${base}${path}`, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(3000),
  });
  if (!response.ok) return { ok: false, status: response.status };
  return { ok: true, status: response.status, data: await response.json() as Record<string, unknown> };
}

export function createAcademyServer(
  db: DatabaseSync,
  distDirectory = process.env.ACADEMY_DIST || 'dist',
  arenaUrl = process.env.ARGUMENT_ARENA_URL || '',
): Server {
  return createServer((request, response) => {
    handleRequest(db, distDirectory, arenaUrl, request, response).catch(error => {
      console.error(error);
      if (!response.headersSent) sendJson(response, 500, { error: 'Internal server error' });
      else response.destroy();
    });
  });
}

async function handleRequest(db: DatabaseSync, distDirectory: string, arenaUrl: string, request: IncomingMessage, response: ServerResponse): Promise<void> {
  const method = request.method ?? 'GET';
  if (method !== 'GET' && method !== 'HEAD') {
    send(response, 405, 'Method not allowed', { Allow: 'GET, HEAD', 'Content-Type': 'text/plain; charset=utf-8' });
    return;
  }

  const pathname = (request.url ?? '/').split('?')[0];
  if (pathname === '/healthz') {
    try {
      db.prepare('SELECT 1 AS ok').get();
      sendJson(response, 200, { ok: true });
    } catch {
      sendJson(response, 500, { ok: false });
    }
    return;
  }

  if (pathname === '/api/library') {
    try {
      sendJson(response, 200, readLibrary(db));
    } catch (error) {
      console.error(error);
      sendJson(response, 500, { error: 'Library unavailable' });
    }
    return;
  }

  if (pathname === '/api/taxonomy') {
    try {
      sendJson(response, 200, readTaxonomy(db));
    } catch (error) {
      console.error(error);
      sendJson(response, 500, { error: 'Taxonomy unavailable' });
    }
    return;
  }

  if (pathname === '/api/arena/stats') {
    if (!arenaUrl.trim()) {
      sendJson(response, 200, unavailableArenaStats('not_configured'));
      return;
    }
    try {
      const upstream = await fetchArenaJson(arenaUrl, '/api/arena/stats');
      if (!upstream.ok || !upstream.data) {
        sendJson(response, 200, unavailableArenaStats('unavailable'));
        return;
      }
      sendJson(response, 200, { available: true, ...upstream.data });
    } catch {
      sendJson(response, 200, unavailableArenaStats('unavailable'));
    }
    return;
  }

  if (pathname.startsWith('/api/arena/profiles/')) {
    const userId = pathname.slice('/api/arena/profiles/'.length);
    if (!/^[1-9][0-9]{0,19}$/.test(userId)) {
      sendJson(response, 400, { error: 'Invalid user ID' });
      return;
    }
    if (!arenaUrl.trim()) {
      sendJson(response, 503, { error: 'Argument Arena unavailable' });
      return;
    }
    try {
      const upstream = await fetchArenaJson(arenaUrl, `/api/arena/profiles/${userId}`);
      if (!upstream.ok || !upstream.data) {
        sendJson(response, 502, { error: 'Argument Arena unavailable' });
        return;
      }
      sendJson(response, 200, upstream.data);
    } catch {
      sendJson(response, 502, { error: 'Argument Arena unavailable' });
    }
    return;
  }

  if (pathname === '/api' || pathname.startsWith('/api/')) {
    sendJson(response, 404, { error: 'Not found' });
    return;
  }

  const target = staticTarget(distDirectory, pathname);
  if (target === null) {
    send(response, 403, 'Forbidden', { 'Content-Type': 'text/plain; charset=utf-8' });
    return;
  }

  try {
    const body = await readFile(target);
    const extension = extname(target).toLowerCase();
    const cacheControl = target.startsWith(`${resolve(distDirectory)}${sep}assets${sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache';
    response.writeHead(200, {
      'Content-Length': body.length,
      'Content-Type': contentTypes[extension] ?? 'application/octet-stream',
      'Cache-Control': cacheControl,
      'X-Content-Type-Options': 'nosniff',
    });
    response.end(method === 'HEAD' ? undefined : body);
  } catch {
    if (pathname.includes('.')) {
      send(response, 404, 'Not found', { 'Content-Type': 'text/plain; charset=utf-8' });
      return;
    }
    try {
      const body = await readFile(resolve(distDirectory, 'index.html'));
      response.writeHead(200, {
        'Content-Length': body.length,
        'Content-Type': contentTypes['.html'],
        'Cache-Control': 'no-cache',
        'X-Content-Type-Options': 'nosniff',
      });
      response.end(method === 'HEAD' ? undefined : body);
    } catch {
      send(response, 404, 'Not found', { 'Content-Type': 'text/plain; charset=utf-8' });
    }
  }
}

function start(): void {
  const host = process.env.ACADEMY_HOST || '127.0.0.1';
  const port = Number(process.env.ACADEMY_PORT || 5174);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error(`Invalid ACADEMY_PORT: ${process.env.ACADEMY_PORT}`);

  const { db } = initializeDatabase(
    process.env.ACADEMY_LIBRARY || defaultLibraryFile,
    process.env.ACADEMY_DB || academyDatabasePath(),
  );
  const server = createAcademyServer(db);
  let closing = false;

  const shutdown = (signal: string) => {
    if (closing) return;
    closing = true;
    console.log(`Received ${signal}; shutting down.`);
    server.close(error => {
      db.close();
      process.exit(error ? 1 : 0);
    });
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));

  server.listen(port, host, () => {
    console.log(`KLEVER Academy listening on http://${host}:${port}`);
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) start();
