import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { request as httpRequest } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Library } from '../src/model.ts';
import { validateLibrary } from '../src/model.ts';
import { createSchema, initializeDatabase, openAcademyDatabase, readLibrary, seedDatabase, syncLibrary } from './db.ts';
import { createAcademyServer } from './index.ts';

const libraryFile = 'data/library.json';
const fixture = JSON.parse(readFileSync(libraryFile, 'utf8')) as Library;

function temporaryDirectory(prefix: string): string {
  return mkdtempSync(join(tmpdir(), prefix));
}

function seededDatabase(directory: string): DatabaseSync {
  const db = openAcademyDatabase(join(directory, 'academy.sqlite'));
  createSchema(db);
  seedDatabase(db, libraryFile);
  return db;
}

test('creates the normalized schema, WAL mode, foreign keys, and busy timeout', () => {
  const directory = temporaryDirectory('academy-schema-');
  const db = openAcademyDatabase(join(directory, 'academy.sqlite'));
  try {
    createSchema(db);
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all()
      .map(row => String(row.name));
    assert.deepEqual(tables, ['discipline_areas', 'disciplines', 'practice', 'resource_areas', 'resource_subjects', 'resources']);
    assert.equal((db.prepare('PRAGMA journal_mode').get() as { journal_mode: string }).journal_mode, 'wal');
    assert.equal((db.prepare('PRAGMA foreign_keys').get() as { foreign_keys: number }).foreign_keys, 1);
    assert.equal((db.prepare('PRAGMA busy_timeout').get() as { timeout: number }).timeout, 5000);
  } finally {
    db.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test('enforces foreign keys for resources, subjects, and related practice', () => {
  const directory = temporaryDirectory('academy-foreign-keys-');
  const db = seededDatabase(directory);
  try {
    const resourceId = String((db.prepare('SELECT id FROM resources ORDER BY position LIMIT 1').get() as { id: string }).id);
    const practice = db.prepare(`
      INSERT INTO practice (id, title, format, subject, resource_id, url, content, status, created_at, updated_at, position)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    assert.throws(() => practice.run('missing', 'Missing', 'Essay', 'Biology', 'no-such-resource', '', '', 'draft', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z', 0));
    assert.throws(() => db.prepare('INSERT INTO resource_subjects (resource_id, subject, position) VALUES (?, ?, ?)').run('no-such-resource', 'Biology', 0));
    practice.run('linked', 'Linked', 'Essay', 'Biology', resourceId, '', '', 'draft', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z', 0);
    assert.throws(() => db.prepare('DELETE FROM resources WHERE id = ?').run(resourceId));
  } finally {
    db.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test('seeds the catalog idempotently and preserves ordering and publication fields', () => {
  const directory = temporaryDirectory('academy-seed-');
  const db = openAcademyDatabase(join(directory, 'academy.sqlite'));
  try {
    createSchema(db);
    const first = seedDatabase(db, libraryFile);
    const second = seedDatabase(db, libraryFile);
    assert.deepEqual(second, first);
    assert.deepEqual(second, validateLibrary(fixture));
    assert.equal((db.prepare('SELECT count(*) AS count FROM resources').get() as { count: number }).count, first.resources.length);
    assert.equal((db.prepare('SELECT count(*) AS count FROM disciplines').get() as { count: number }).count, Object.keys(first.disciplines).length);
    const publication = db.prepare(`
      SELECT r.publication_year, r.publication_publisher, r.publication_isbn
      FROM resources r WHERE r.publication_year IS NOT NULL ORDER BY r.position LIMIT 1
    `).get() as { publication_year: number; publication_publisher: string; publication_isbn: string };
    assert.ok(publication.publication_year > 0);
    assert.ok(publication.publication_publisher);
    assert.match(publication.publication_isbn, /^97[89]\d{10}$/);
  } finally {
    db.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test('invalid learning data fails without changing an existing database', () => {
  const directory = temporaryDirectory('academy-invalid-');
  const databaseFile = join(directory, 'academy.sqlite');
  const db = openAcademyDatabase(databaseFile);
  try {
    createSchema(db);
    seedDatabase(db, libraryFile);
    const before = readLibrary(db);
    const invalid = structuredClone(fixture);
    invalid.practice.push({
      id: 'broken', title: 'Broken', format: 'Essay', subject: 'Biology', resourceId: 'missing-resource',
      url: '', content: '', status: 'draft', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
    });
    assert.throws(() => syncLibrary(db, invalid), /Invalid practice/);
    assert.deepEqual(readLibrary(db), before);
  } finally {
    db.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test('startup validation rejects an invalid catalog before touching the database', () => {
  const directory = temporaryDirectory('academy-startup-');
  const databaseFile = join(directory, 'academy.sqlite');
  const initialized = initializeDatabase(libraryFile, databaseFile);
  const before = readLibrary(initialized.db);
  initialized.db.close();
  try {
    const invalid = structuredClone(fixture);
    invalid.resources[0].subjects = ['Missing discipline'];
    const invalidFile = join(directory, 'library.json');
    writeFileSync(invalidFile, JSON.stringify(invalid));
    assert.throws(() => initializeDatabase(invalidFile, databaseFile), /Invalid/);
    const db = openAcademyDatabase(databaseFile);
    try {
      assert.deepEqual(readLibrary(db), before);
    } finally {
      db.close();
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('serves health, live library data, static assets, SPA fallback, and rejects traversal', async () => {
  const directory = temporaryDirectory('academy-http-');
  const distDirectory = join(directory, 'dist');
  mkdirSync(join(distDirectory, 'assets'), { recursive: true });
  writeFileSync(join(distDirectory, 'index.html'), '<!doctype html><div id="root"></div>');
  writeFileSync(join(distDirectory, 'assets', 'app.js'), 'console.log("academy");');
  writeFileSync(join(directory, 'secret.txt'), 'secret');

  const db = seededDatabase(directory);
  const server = createAcademyServer(db, distDirectory);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as { port: number }).port;
  try {
    const health = await fetch(`http://127.0.0.1:${port}/healthz`);
    assert.equal(health.status, 200);
    assert.deepEqual(await health.json(), { ok: true });

    const api = await fetch(`http://127.0.0.1:${port}/api/library`);
    assert.equal(api.status, 200);
    assert.equal(api.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await api.json(), readLibrary(db));

    const asset = await fetch(`http://127.0.0.1:${port}/assets/app.js`);
    assert.equal(asset.status, 200);
    assert.match(asset.headers.get('content-type') ?? '', /text\/javascript/);
    assert.match(asset.headers.get('cache-control') ?? '', /immutable/);
    assert.equal(await asset.text(), 'console.log("academy");');

    const spa = await fetch(`http://127.0.0.1:${port}/practice`);
    assert.equal(spa.status, 200);
    assert.match(await spa.text(), /<div id="root"><\/div>/);
    assert.equal((await fetch(`http://127.0.0.1:${port}/api/missing`)).status, 404);
    assert.equal((await fetch(`http://127.0.0.1:${port}/assets/missing.js`)).status, 404);

    const traversal = await rawGet(port, '/..%2fsecret.txt');
    assert.equal(traversal.status, 403);
    assert.equal(traversal.body, 'Forbidden');
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
    db.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

function rawGet(port: number, path: string): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const request = httpRequest({ host: '127.0.0.1', port, path, method: 'GET' }, response => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', chunk => { body += chunk; });
      response.on('end', () => resolve({ status: response.statusCode ?? 0, body }));
    });
    request.on('error', reject);
    request.end();
  });
}
