/**
 * Database barrel: connection (better-sqlite3 singleton, WAL + FKs) and
 * schema live in their own modules; existing `../db/index.js` imports
 * across the server keep working through these re-exports.
 */
export { getDb, closeDb } from './connection.js';
export { initSchema, type BookRow, type UserRow } from './schema.js';
