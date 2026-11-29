import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { validateLibrary } from '../src/model.ts';
import type { Library, Practice, Resource } from '../src/model.ts';

export const defaultLibraryFile = 'data/library.json';

export function academyDatabasePath(dataDirectory = process.env.ACADEMY_DATA || '.local') {
  return join(dataDirectory, 'academy.sqlite');
}

export function openAcademyDatabase(filename = academyDatabasePath()): DatabaseSync {
  if (filename !== ':memory:') mkdirSync(dirname(resolve(filename)), { recursive: true });
  const db = new DatabaseSync(filename);
  db.exec('PRAGMA busy_timeout = 5000');
  db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA foreign_keys = ON');
  return db;
}

export function createSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS disciplines (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      position INTEGER NOT NULL UNIQUE
    );

    CREATE TABLE IF NOT EXISTS discipline_areas (
      discipline_id INTEGER NOT NULL REFERENCES disciplines(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      position INTEGER NOT NULL,
      PRIMARY KEY (discipline_id, name),
      UNIQUE (discipline_id, position)
    );

    CREATE TABLE IF NOT EXISTS resources (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      creator TEXT NOT NULL,
      format TEXT NOT NULL,
      tier INTEGER NOT NULL CHECK (tier BETWEEN 1 AND 5),
      overview INTEGER CHECK (overview IN (0, 1) OR overview IS NULL),
      specialty TEXT,
      url TEXT NOT NULL,
      description TEXT NOT NULL,
      notes TEXT NOT NULL,
      publication_year INTEGER,
      publication_publisher TEXT,
      publication_edition TEXT,
      publication_binding TEXT,
      publication_isbn TEXT,
      publication_pages INTEGER,
      publication_source_url TEXT,
      status TEXT NOT NULL CHECK (status IN ('planned', 'learning', 'completed')),
      progress INTEGER NOT NULL CHECK (progress BETWEEN 0 AND 100),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      position INTEGER NOT NULL UNIQUE
    );

    CREATE TABLE IF NOT EXISTS resource_subjects (
      resource_id TEXT NOT NULL REFERENCES resources(id) ON DELETE CASCADE,
      subject TEXT NOT NULL,
      position INTEGER NOT NULL,
      PRIMARY KEY (resource_id, subject),
      UNIQUE (resource_id, position)
    );

    CREATE TABLE IF NOT EXISTS resource_areas (
      resource_id TEXT NOT NULL REFERENCES resources(id) ON DELETE CASCADE,
      area TEXT NOT NULL,
      position INTEGER NOT NULL,
      PRIMARY KEY (resource_id, area),
      UNIQUE (resource_id, position)
    );

    CREATE TABLE IF NOT EXISTS practice (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      format TEXT NOT NULL,
      subject TEXT NOT NULL,
      resource_id TEXT REFERENCES resources(id) ON DELETE RESTRICT,
      url TEXT NOT NULL,
      content TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('draft', 'finished')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      position INTEGER NOT NULL UNIQUE
    );
  `);
}

export function loadLibraryFile(dataFile = defaultLibraryFile): Library {
  return validateLibrary(JSON.parse(readFileSync(dataFile, 'utf8')));
}

function writeLibrary(db: DatabaseSync, library: Library): void {
  db.exec('DELETE FROM practice');
  db.exec('DELETE FROM resource_areas');
  db.exec('DELETE FROM resource_subjects');
  db.exec('DELETE FROM resources');
  db.exec('DELETE FROM discipline_areas');
  db.exec('DELETE FROM disciplines');

  const insertDiscipline = db.prepare('INSERT INTO disciplines (name, position) VALUES (?, ?)');
  const insertArea = db.prepare('INSERT INTO discipline_areas (discipline_id, name, position) VALUES (?, ?, ?)');
  Object.entries(library.disciplines).forEach(([name, areas], position) => {
    const disciplineId = Number(insertDiscipline.run(name, position).lastInsertRowid);
    areas.forEach((area, areaPosition) => insertArea.run(disciplineId, area, areaPosition));
  });

  const insertResource = db.prepare(`
    INSERT INTO resources (
      id, title, creator, format, tier, overview, specialty, url, description, notes,
      publication_year, publication_publisher, publication_edition, publication_binding,
      publication_isbn, publication_pages, publication_source_url,
      status, progress, created_at, updated_at, position
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertSubject = db.prepare('INSERT INTO resource_subjects (resource_id, subject, position) VALUES (?, ?, ?)');
  const insertResourceArea = db.prepare('INSERT INTO resource_areas (resource_id, area, position) VALUES (?, ?, ?)');
  library.resources.forEach((resource, position) => {
    const publication = resource.publication;
    insertResource.run(
      resource.id,
      resource.title,
      resource.creator,
      resource.format,
      resource.tier,
      resource.overview === undefined ? null : Number(resource.overview),
      resource.specialty ?? null,
      resource.url,
      resource.description,
      resource.notes,
      publication?.year ?? null,
      publication?.publisher ?? null,
      publication?.edition ?? null,
      publication?.binding ?? null,
      publication?.isbn ?? null,
      publication?.pages ?? null,
      publication?.sourceUrl ?? null,
      resource.status === 'prerequisites' ? 'planned' : resource.status,
      resource.progress,
      resource.createdAt,
      resource.updatedAt,
      position,
    );
    resource.subjects.forEach((subject, subjectPosition) => insertSubject.run(resource.id, subject, subjectPosition));
    (resource.areas ?? []).forEach((area, areaPosition) => insertResourceArea.run(resource.id, area, areaPosition));
  });

  const insertPractice = db.prepare(`
    INSERT INTO practice (
      id, title, format, subject, resource_id, url, content, status, created_at, updated_at, position
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  library.practice.forEach((item, position) => insertPractice.run(
    item.id,
    item.title,
    item.format,
    item.subject,
    item.resourceId,
    item.url,
    item.content,
    item.status,
    item.createdAt,
    item.updatedAt,
    position,
  ));
}

export function readLibrary(db: DatabaseSync): Library {
  const disciplines: Record<string, string[]> = {};
  const areaStatement = db.prepare('SELECT name FROM discipline_areas WHERE discipline_id = ? ORDER BY position');
  const disciplineRows = db.prepare('SELECT id, name FROM disciplines ORDER BY position').all() as unknown as { id: number; name: string }[];
  for (const discipline of disciplineRows) {
    disciplines[discipline.name] = (areaStatement.all(discipline.id) as unknown as { name: string }[]).map(area => area.name);
  }

  const subjectsStatement = db.prepare('SELECT subject FROM resource_subjects WHERE resource_id = ? ORDER BY position');
  const areasStatement = db.prepare('SELECT area FROM resource_areas WHERE resource_id = ? ORDER BY position');
  const resourceRows = db.prepare(`
    SELECT id, title, creator, format, tier, overview, specialty, url, description, notes,
      publication_year, publication_publisher, publication_edition, publication_binding,
      publication_isbn, publication_pages, publication_source_url,
      status, progress, created_at, updated_at
    FROM resources ORDER BY position
  `).all() as unknown as ResourceRow[];
  const resources = resourceRows.map((row): Resource => {
    const publication: NonNullable<Resource['publication']> | undefined = row.publication_year === null ? undefined : {
      year: Number(row.publication_year),
      publisher: String(row.publication_publisher),
      ...(row.publication_edition === null ? {} : { edition: row.publication_edition }),
      ...(row.publication_binding === null ? {} : { binding: row.publication_binding }),
      ...(row.publication_isbn === null ? {} : { isbn: row.publication_isbn }),
      ...(row.publication_pages === null ? {} : { pages: Number(row.publication_pages) }),
      sourceUrl: String(row.publication_source_url),
    };
    const areas = (areasStatement.all(row.id) as unknown as { area: string }[]).map(area => area.area);
    return {
      id: row.id,
      title: row.title,
      creator: row.creator,
      format: row.format as Resource['format'],
      tier: row.tier as Resource['tier'],
      subjects: (subjectsStatement.all(row.id) as unknown as { subject: string }[]).map(subject => subject.subject),
      ...(row.overview === null ? {} : { overview: row.overview === 1 }),
      ...(areas.length === 0 ? {} : { areas }),
      ...(row.specialty === null ? {} : { specialty: row.specialty }),
      url: row.url,
      description: row.description,
      notes: row.notes,
      ...(publication === undefined ? {} : { publication }),
      status: row.status as Resource['status'],
      progress: row.progress,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  });

  const practiceRows = db.prepare(`
    SELECT id, title, format, subject, resource_id, url, content, status, created_at, updated_at
    FROM practice ORDER BY position
  `).all() as unknown as PracticeRow[];
  const practice = practiceRows.map((row): Practice => ({
    id: row.id,
    title: row.title,
    format: row.format as Practice['format'],
    subject: row.subject,
    resourceId: row.resource_id,
    url: row.url,
    content: row.content,
    status: row.status as Practice['status'],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));

  return validateLibrary({ version: 1, disciplines, resources, practice });
}

function replaceLibrary(db: DatabaseSync, library: Library): void {
  db.exec('BEGIN IMMEDIATE');
  try {
    writeLibrary(db, library);
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function syncLibrary(db: DatabaseSync, data: unknown): Library {
  createSchema(db);
  replaceLibrary(db, validateLibrary(data));
  return readLibrary(db);
}

export function seedDatabase(db: DatabaseSync, dataFile = defaultLibraryFile): Library {
  createSchema(db);
  replaceLibrary(db, loadLibraryFile(dataFile));
  return readLibrary(db);
}

export function initializeDatabase(
  dataFile = defaultLibraryFile,
  databaseFile = academyDatabasePath(),
): { db: DatabaseSync; library: Library } {
  const library = loadLibraryFile(dataFile);
  const db = openAcademyDatabase(databaseFile);
  try {
    createSchema(db);
    replaceLibrary(db, library);
    return { db, library: readLibrary(db) };
  } catch (error) {
    db.close();
    throw error;
  }
}

interface ResourceRow {
  id: string;
  title: string;
  creator: string;
  format: string;
  tier: number;
  overview: number | null;
  specialty: string | null;
  url: string;
  description: string;
  notes: string;
  publication_year: number | null;
  publication_publisher: string | null;
  publication_edition: string | null;
  publication_binding: string | null;
  publication_isbn: string | null;
  publication_pages: number | null;
  publication_source_url: string | null;
  status: string;
  progress: number;
  created_at: string;
  updated_at: string;
}

interface PracticeRow {
  id: string;
  title: string;
  format: string;
  subject: string;
  resource_id: string | null;
  url: string;
  content: string;
  status: string;
  created_at: string;
  updated_at: string;
}
