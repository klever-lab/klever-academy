import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { request as httpRequest } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Library } from '../src/model.ts';
import { validateLibrary } from '../src/model.ts';
import {
  createSchema, initializeDatabase, openAcademyDatabase,
  readDerivedResourceTaxonomy, readLibrary, readTaxonomy, seedDatabase, syncLibrary,
} from './db.ts';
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

test('creates the normalized OpenAlex schema, WAL mode, foreign keys, and busy timeout', () => {
  const directory = temporaryDirectory('academy-schema-');
  const db = openAcademyDatabase(join(directory, 'academy.sqlite'));
  try {
    createSchema(db);
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all()
      .map(row => String(row.name));
    assert.deepEqual(tables, [
      'discipline_areas',
      'disciplines',
      'openalex_domains',
      'openalex_fields',
      'openalex_keywords',
      'openalex_subfields',
      'openalex_topics',
      'practice',
      'resource_areas',
      'resource_keywords',
      'resource_prerequisite_topics',
      'resource_topics',
      'resources',
    ]);
    assert.equal((db.prepare('PRAGMA journal_mode').get() as { journal_mode: string }).journal_mode, 'wal');
    assert.equal((db.prepare('PRAGMA foreign_keys').get() as { foreign_keys: number }).foreign_keys, 1);
    assert.equal((db.prepare('PRAGMA busy_timeout').get() as { timeout: number }).timeout, 5000);
  } finally {
    db.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test('enforces foreign keys for OpenAlex hierarchy, resource links, and related practice', () => {
  const directory = temporaryDirectory('academy-foreign-keys-');
  const db = seededDatabase(directory);
  try {
    const resourceId = String((db.prepare('SELECT id FROM resources ORDER BY position LIMIT 1').get() as { id: string }).id);
    const topicId = String((db.prepare('SELECT id FROM openalex_topics LIMIT 1').get() as { id: string }).id);
    const keywordId = String((db.prepare('SELECT id FROM openalex_keywords LIMIT 1').get() as { id: string }).id);

    assert.throws(() => db.prepare('INSERT INTO openalex_fields (id, name, domain_id) VALUES (?, ?, ?)').run('999', 'Bad Field', '9'));
    assert.throws(() => db.prepare('INSERT INTO openalex_subfields (id, name, field_id) VALUES (?, ?, ?)').run('9999', 'Bad Subfield', '999'));
    assert.throws(() => db.prepare('INSERT INTO openalex_topics (id, name, subfield_id) VALUES (?, ?, ?)').run('T99999', 'Bad Topic', '9999'));
    assert.throws(() => db.prepare('INSERT INTO disciplines (field_id, position) VALUES (?, ?)').run('999', 99));
    assert.throws(() => db.prepare('INSERT INTO resource_topics (resource_id, topic_id, position) VALUES (?, ?, ?)').run('no-such-resource', topicId, 0));
    assert.throws(() => db.prepare('INSERT INTO resource_topics (resource_id, topic_id, position) VALUES (?, ?, ?)').run(resourceId, 'T99999', 99));
    assert.throws(() => db.prepare('INSERT INTO resource_prerequisite_topics (resource_id, topic_id, position) VALUES (?, ?, ?)').run('no-such-resource', topicId, 0));
    assert.throws(() => db.prepare('INSERT INTO resource_prerequisite_topics (resource_id, topic_id, position) VALUES (?, ?, ?)').run(resourceId, 'T99999', 99));
    assert.throws(() => db.prepare('INSERT INTO resource_keywords (resource_id, keyword_id, position) VALUES (?, ?, ?)').run('no-such-resource', keywordId, 0));
    assert.throws(() => db.prepare('INSERT INTO resource_keywords (resource_id, keyword_id, position) VALUES (?, ?, ?)').run(resourceId, 'missing-slug', 99));

    const practice = db.prepare(`
      INSERT INTO practice (id, title, format, subject, resource_id, url, content, status, created_at, updated_at, position)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    assert.throws(() => practice.run('missing', 'Missing', 'Essay', 'Biology', 'no-such-resource', '', '', 'draft', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z', 0));
    practice.run('linked', 'Linked', 'Essay', 'Biology', resourceId, '', '', 'draft', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z', 0);
    assert.throws(() => db.prepare('DELETE FROM resources WHERE id = ?').run(resourceId));
  } finally {
    db.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test('derives unique subfields, fields, and domains in primary-first order via SQL joins', () => {
  const directory = temporaryDirectory('academy-derive-');
  const db = seededDatabase(directory);
  try {
    // human-biology has topics T10529 (SF 2802, F 28, D 1), T10174 (SF 1105, F 11, D 1), T10056 (SF 2804, F 28, D 1)
    assert.deepEqual(readDerivedResourceTaxonomy(db, 'human-biology'), {
      domains: ['1'],
      fields: ['28', '11'],
      subfields: ['2802', '1105', '2804'],
    });
    // alexey-guzey-on-sleep has topics T10316 (SF 3205, F 32, D 2) and T10136 (SF 2613, F 26, D 3)
    assert.deepEqual(readDerivedResourceTaxonomy(db, 'alexey-guzey-on-sleep'), {
      domains: ['2', '3'],
      fields: ['32', '26'],
      subfields: ['3205', '2613'],
    });
    // great-psychotherapy-debate teaches T10214 (SF 3203, F 32, D 2); its prerequisiteTopics (T10206, T10136, T10853) stay excluded
    assert.deepEqual(readDerivedResourceTaxonomy(db, 'great-psychotherapy-debate'), {
      domains: ['2'],
      fields: ['32'],
      subfields: ['3203'],
    });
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

    const brokenChain = structuredClone(fixture);
    const firstTopic = Object.keys(brokenChain.taxonomy.topics)[0];
    brokenChain.taxonomy.topics[firstTopic].subfieldId = '999999';
    assert.throws(() => syncLibrary(db, brokenChain), /Invalid OpenAlex topic/);
    assert.deepEqual(readLibrary(db), before);

    const missingPrereq = structuredClone(fixture);
    delete (missingPrereq.resources[0] as unknown as Record<string, unknown>).prerequisiteTopics;
    assert.throws(() => syncLibrary(db, missingPrereq), /Invalid resources/);
    assert.deepEqual(readLibrary(db), before);

    const unknownPrereq = structuredClone(fixture);
    unknownPrereq.resources[0].prerequisiteTopics = ['T99999999'];
    assert.throws(() => syncLibrary(db, unknownPrereq), /Invalid resources/);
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
    invalid.resources[0].topics = ['T99999999'];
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

test('serves health, live library and taxonomy data, static assets, SPA fallback, and rejects traversal', async () => {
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

    const taxonomy = await fetch(`http://127.0.0.1:${port}/api/taxonomy`);
    assert.equal(taxonomy.status, 200);
    assert.equal(taxonomy.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await taxonomy.json(), readTaxonomy(db));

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

    const arenaOff = await fetch(`http://127.0.0.1:${port}/api/arena/stats`);
    assert.equal(arenaOff.status, 200);
    const arenaOffBody = await arenaOff.json() as { available: boolean; reason: string };
    assert.equal(arenaOffBody.available, false);
    assert.equal(arenaOffBody.reason, 'not_configured');
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
    db.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test('proxies live Argument Arena stats and public profiles with graceful fallback', async () => {
  const { createServer } = await import('node:http');
  const directory = temporaryDirectory('academy-arena-');
  const distDirectory = join(directory, 'dist');
  mkdirSync(distDirectory, { recursive: true });
  writeFileSync(join(distDirectory, 'index.html'), '<!doctype html><div id="root"></div>');
  const upstream = createServer((req, res) => {
    if (req.url === '/api/arena/stats') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        organization: 'https://github.com/klever-lab',
        academy: 'https://academy.klever.lol',
        repository: 'https://github.com/klever-lab/argument-arena',
        ready: true,
        updated_at: 1700000000,
        counts: { total: 4, lfg: 1, active: 1, paused: 0, judging: 0, closed: 2, rated: 2, chess_clock: 1 },
        leaderboard: [{ rank: 1, user: '1001', display_name: 'Alice', rating: 1016, wins: 2, losses: 0, draws: 0, forfeits: 0, matches: 2 }],
        recent_matches: [],
      }));
      return;
    }
    if (req.url === '/api/arena/profiles/1001') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ user: '1001', display_name: 'Alice', profile_visibility: 'private', statistics: { wins: 2, losses: 0, draws: 0, forfeits: 0, cancelled: 0, inconclusive: 0 }, matches: [], profile: null }));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise<void>(resolve => upstream.listen(0, '127.0.0.1', resolve));
  const upstreamPort = (upstream.address() as { port: number }).port;
  const db = seededDatabase(directory);
  const server = createAcademyServer(db, distDirectory, `http://127.0.0.1:${upstreamPort}`);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as { port: number }).port;
  try {
    const statsRes = await fetch(`http://127.0.0.1:${port}/api/arena/stats`);
    assert.equal(statsRes.status, 200);
    const stats = await statsRes.json() as { available: boolean; counts: { total: number }; leaderboard: { display_name: string }[] };
    assert.equal(stats.available, true);
    assert.equal(stats.counts.total, 4);
    assert.equal(stats.leaderboard[0].display_name, 'Alice');

    const profileRes = await fetch(`http://127.0.0.1:${port}/api/arena/profiles/1001`);
    assert.equal(profileRes.status, 200);
    assert.equal((await profileRes.json() as { profile_visibility: string }).profile_visibility, 'private');

    const badProfile = await fetch(`http://127.0.0.1:${port}/api/arena/profiles/invalid`);
    assert.equal(badProfile.status, 400);

    await new Promise<void>(resolve => upstream.close(() => resolve()));
    const offlineRes = await fetch(`http://127.0.0.1:${port}/api/arena/stats`);
    assert.equal(offlineRes.status, 200);
    const offline = await offlineRes.json() as { available: boolean; reason: string };
    assert.equal(offline.available, false);
    assert.equal(offline.reason, 'unavailable');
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
