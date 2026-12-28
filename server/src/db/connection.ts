import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { initSchema } from './schema.js';

let db: Database.Database | null = null;

/**
 * Opens (once) the SQLite database at DATABASE_PATH (falling back to the
 * legacy DB_PATH alias), creating the parent directory automatically.
 * WAL journaling and foreign-key enforcement are enabled on the connection.
 */
export function getDb(): Database.Database {
  if (db) return db;
  const rawPath = process.env.DB_PATH || process.env.DATABASE_PATH || './data/foliohaus.db';
  const dbPath = rawPath === ':memory:' ? rawPath : path.resolve(process.cwd(), rawPath);
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  initSchema(db);
  return db;
}

export function closeDb(): void {
  db?.close();
  db = null;
}
