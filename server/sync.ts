import { academyDatabasePath, defaultLibraryFile, initializeDatabase } from './db.ts';

const dataFile = process.argv[2] || process.env.ACADEMY_LIBRARY || defaultLibraryFile;
const databaseFile = process.argv[3] || process.env.ACADEMY_DB || academyDatabasePath();
const { db, library } = initializeDatabase(dataFile, databaseFile);
try {
  console.log(`Synced ${library.resources.length} resources and ${library.practice.length} practice entries into ${databaseFile}.`);
} finally {
  db.close();
}
