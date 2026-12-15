import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { validateLibrary } from '../src/model.ts';
import type { DerivedTaxonomy, Library, Practice, Resource, Taxonomy } from '../src/model.ts';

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
  const hasLegacySubjects = Boolean(
    db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'resource_subjects'").get(),
  );
  if (hasLegacySubjects) {
    db.exec(`
      DROP TABLE IF EXISTS practice;
      DROP TABLE IF EXISTS resource_areas;
      DROP TABLE IF EXISTS resource_subjects;
      DROP TABLE IF EXISTS resources;
      DROP TABLE IF EXISTS discipline_areas;
      DROP TABLE IF EXISTS disciplines;
    `);
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS openalex_domains (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS openalex_fields (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      domain_id TEXT NOT NULL REFERENCES openalex_domains(id)
    );

    CREATE TABLE IF NOT EXISTS openalex_subfields (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      field_id TEXT NOT NULL REFERENCES openalex_fields(id)
    );

    CREATE TABLE IF NOT EXISTS openalex_topics (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      subfield_id TEXT NOT NULL REFERENCES openalex_subfields(id)
    );

    CREATE TABLE IF NOT EXISTS openalex_keywords (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS disciplines (
      field_id TEXT PRIMARY KEY REFERENCES openalex_fields(id),
      position INTEGER NOT NULL UNIQUE
    );

    CREATE TABLE IF NOT EXISTS discipline_areas (
      field_id TEXT NOT NULL REFERENCES disciplines(field_id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      position INTEGER NOT NULL,
      PRIMARY KEY (field_id, name),
      UNIQUE (field_id, position)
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

    CREATE TABLE IF NOT EXISTS resource_topics (
      resource_id TEXT NOT NULL REFERENCES resources(id) ON DELETE CASCADE,
      topic_id TEXT NOT NULL REFERENCES openalex_topics(id),
      position INTEGER NOT NULL,
      PRIMARY KEY (resource_id, topic_id),
      UNIQUE (resource_id, position)
    );

    CREATE TABLE IF NOT EXISTS resource_prerequisite_topics (
      resource_id TEXT NOT NULL REFERENCES resources(id) ON DELETE CASCADE,
      topic_id TEXT NOT NULL REFERENCES openalex_topics(id),
      position INTEGER NOT NULL,
      PRIMARY KEY (resource_id, topic_id),
      UNIQUE (resource_id, position)
    );

    CREATE TABLE IF NOT EXISTS resource_keywords (
      resource_id TEXT NOT NULL REFERENCES resources(id) ON DELETE CASCADE,
      keyword_id TEXT NOT NULL REFERENCES openalex_keywords(id),
      position INTEGER NOT NULL,
      PRIMARY KEY (resource_id, keyword_id),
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
  db.exec('DELETE FROM resource_keywords');
  db.exec('DELETE FROM resource_prerequisite_topics');
  db.exec('DELETE FROM resource_topics');
  db.exec('DELETE FROM resources');
  db.exec('DELETE FROM discipline_areas');
  db.exec('DELETE FROM disciplines');
  db.exec('DELETE FROM openalex_topics');
  db.exec('DELETE FROM openalex_subfields');
  db.exec('DELETE FROM openalex_fields');
  db.exec('DELETE FROM openalex_domains');
  db.exec('DELETE FROM openalex_keywords');

  const insertDomain = db.prepare('INSERT INTO openalex_domains (id, name) VALUES (?, ?)');
  for (const [id, entry] of Object.entries(library.taxonomy.domains)) {
    insertDomain.run(id, entry.name);
  }
  const insertField = db.prepare('INSERT INTO openalex_fields (id, name, domain_id) VALUES (?, ?, ?)');
  for (const [id, entry] of Object.entries(library.taxonomy.fields)) {
    insertField.run(id, entry.name, entry.domainId);
  }
  const insertSubfield = db.prepare('INSERT INTO openalex_subfields (id, name, field_id) VALUES (?, ?, ?)');
  for (const [id, entry] of Object.entries(library.taxonomy.subfields)) {
    insertSubfield.run(id, entry.name, entry.fieldId);
  }
  const insertTopic = db.prepare('INSERT INTO openalex_topics (id, name, subfield_id) VALUES (?, ?, ?)');
  for (const [id, entry] of Object.entries(library.taxonomy.topics)) {
    insertTopic.run(id, entry.name, entry.subfieldId);
  }
  const insertKeyword = db.prepare('INSERT INTO openalex_keywords (id, name) VALUES (?, ?)');
  for (const [id, entry] of Object.entries(library.taxonomy.keywords)) {
    insertKeyword.run(id, entry.name);
  }

  const insertDiscipline = db.prepare('INSERT INTO disciplines (field_id, position) VALUES (?, ?)');
  const insertArea = db.prepare('INSERT INTO discipline_areas (field_id, name, position) VALUES (?, ?, ?)');
  Object.entries(library.disciplines).forEach(([fieldId, areas], position) => {
    insertDiscipline.run(fieldId, position);
    areas.forEach((area, areaPosition) => insertArea.run(fieldId, area, areaPosition));
  });

  const insertResource = db.prepare(`
    INSERT INTO resources (
      id, title, creator, format, tier, overview, specialty, url, description, notes,
      publication_year, publication_publisher, publication_edition, publication_binding,
      publication_isbn, publication_pages, publication_source_url,
      status, progress, created_at, updated_at, position
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertTopicLink = db.prepare('INSERT INTO resource_topics (resource_id, topic_id, position) VALUES (?, ?, ?)');
  const insertPrerequisiteTopicLink = db.prepare('INSERT INTO resource_prerequisite_topics (resource_id, topic_id, position) VALUES (?, ?, ?)');
  const insertKeywordLink = db.prepare('INSERT INTO resource_keywords (resource_id, keyword_id, position) VALUES (?, ?, ?)');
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
    resource.topics.forEach((topicId, topicPosition) => insertTopicLink.run(resource.id, topicId, topicPosition));
    resource.prerequisiteTopics.forEach((topicId, topicPosition) => insertPrerequisiteTopicLink.run(resource.id, topicId, topicPosition));
    resource.keywords.forEach((keywordId, keywordPosition) => insertKeywordLink.run(resource.id, keywordId, keywordPosition));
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

export function readTaxonomy(db: DatabaseSync): Taxonomy {
  const domains = Object.fromEntries(
    (db.prepare('SELECT id, name FROM openalex_domains ORDER BY id').all() as unknown as { id: string; name: string }[])
      .map(row => [row.id, { name: row.name }]),
  );
  const fields = Object.fromEntries(
    (db.prepare('SELECT id, name, domain_id FROM openalex_fields ORDER BY id').all() as unknown as { id: string; name: string; domain_id: string }[])
      .map(row => [row.id, { name: row.name, domainId: row.domain_id }]),
  );
  const subfields = Object.fromEntries(
    (db.prepare('SELECT id, name, field_id FROM openalex_subfields ORDER BY id').all() as unknown as { id: string; name: string; field_id: string }[])
      .map(row => [row.id, { name: row.name, fieldId: row.field_id }]),
  );
  const topics = Object.fromEntries(
    (db.prepare('SELECT id, name, subfield_id FROM openalex_topics ORDER BY id').all() as unknown as { id: string; name: string; subfield_id: string }[])
      .map(row => [row.id, { name: row.name, subfieldId: row.subfield_id }]),
  );
  const keywords = Object.fromEntries(
    (db.prepare('SELECT id, name FROM openalex_keywords ORDER BY id').all() as unknown as { id: string; name: string }[])
      .map(row => [row.id, { name: row.name }]),
  );
  return { domains, fields, subfields, topics, keywords };
}

export function readDerivedResourceTaxonomy(db: DatabaseSync, resourceId: string): DerivedTaxonomy {
  const subfields = (db.prepare(`
    SELECT s.id
    FROM resource_topics rt
    JOIN openalex_topics t ON t.id = rt.topic_id
    JOIN openalex_subfields s ON s.id = t.subfield_id
    WHERE rt.resource_id = ?
    GROUP BY s.id
    ORDER BY MIN(rt.position)
  `).all(resourceId) as unknown as { id: string }[]).map(row => row.id);

  const fields = (db.prepare(`
    SELECT f.id
    FROM resource_topics rt
    JOIN openalex_topics t ON t.id = rt.topic_id
    JOIN openalex_subfields s ON s.id = t.subfield_id
    JOIN openalex_fields f ON f.id = s.field_id
    WHERE rt.resource_id = ?
    GROUP BY f.id
    ORDER BY MIN(rt.position)
  `).all(resourceId) as unknown as { id: string }[]).map(row => row.id);

  const domains = (db.prepare(`
    SELECT d.id
    FROM resource_topics rt
    JOIN openalex_topics t ON t.id = rt.topic_id
    JOIN openalex_subfields s ON s.id = t.subfield_id
    JOIN openalex_fields f ON f.id = s.field_id
    JOIN openalex_domains d ON d.id = f.domain_id
    WHERE rt.resource_id = ?
    GROUP BY d.id
    ORDER BY MIN(rt.position)
  `).all(resourceId) as unknown as { id: string }[]).map(row => row.id);

  return { domains, fields, subfields };
}

export function readLibrary(db: DatabaseSync): Library {
  const taxonomy = readTaxonomy(db);
  const disciplines: Record<string, string[]> = {};
  const areaStatement = db.prepare('SELECT name FROM discipline_areas WHERE field_id = ? ORDER BY position');
  const disciplineRows = db.prepare('SELECT field_id FROM disciplines ORDER BY position').all() as unknown as { field_id: string }[];
  for (const discipline of disciplineRows) {
    disciplines[discipline.field_id] = (areaStatement.all(discipline.field_id) as unknown as { name: string }[]).map(area => area.name);
  }

  const topicsStatement = db.prepare(`
    SELECT rt.topic_id
    FROM resource_topics rt
    JOIN openalex_topics t ON t.id = rt.topic_id
    JOIN openalex_subfields s ON s.id = t.subfield_id
    JOIN openalex_fields f ON f.id = s.field_id
    JOIN openalex_domains d ON d.id = f.domain_id
    WHERE rt.resource_id = ?
    ORDER BY rt.position
  `);
  const prerequisiteTopicsStatement = db.prepare(`
    SELECT rpt.topic_id
    FROM resource_prerequisite_topics rpt
    JOIN openalex_topics t ON t.id = rpt.topic_id
    JOIN openalex_subfields s ON s.id = t.subfield_id
    JOIN openalex_fields f ON f.id = s.field_id
    JOIN openalex_domains d ON d.id = f.domain_id
    WHERE rpt.resource_id = ?
    ORDER BY rpt.position
  `);
  const keywordsStatement = db.prepare(`
    SELECT rk.keyword_id
    FROM resource_keywords rk
    JOIN openalex_keywords k ON k.id = rk.keyword_id
    WHERE rk.resource_id = ?
    ORDER BY rk.position
  `);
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
      topics: (topicsStatement.all(row.id) as unknown as { topic_id: string }[]).map(topic => topic.topic_id),
      prerequisiteTopics: (prerequisiteTopicsStatement.all(row.id) as unknown as { topic_id: string }[]).map(topic => topic.topic_id),
      keywords: (keywordsStatement.all(row.id) as unknown as { keyword_id: string }[]).map(keyword => keyword.keyword_id),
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

  return validateLibrary({ version: 1, taxonomy, disciplines, resources, practice });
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
