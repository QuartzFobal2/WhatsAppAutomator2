// Database migrations system
// This file manages database schema versions and migrations

const CURRENT_SCHEMA_VERSION = 1;

/**
 * Get current schema version from database
 */
function getCurrentSchemaVersion(db) {
  try {
    // Check if schema_migrations table exists
    const tableCheck = db.prepare(`
      SELECT name FROM sqlite_master 
      WHERE type='table' AND name='schema_migrations'
    `).get();
    
    if (!tableCheck) {
      return 0; // No migrations table = version 0
    }
    
    const result = db.prepare('SELECT version FROM schema_migrations ORDER BY version DESC LIMIT 1').get();
    return result ? result.version : 0;
  } catch (error) {
    return 0;
  }
}

/**
 * Create schema_migrations table
 */
function createMigrationsTable(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      applied_at INTEGER NOT NULL DEFAULT (unixepoch()),
      description TEXT
    )
  `);
}

/**
 * Record that a migration was applied
 */
function recordMigration(db, version, description) {
  const stmt = db.prepare(`
    INSERT INTO schema_migrations (version, applied_at, description)
    VALUES (?, unixepoch(), ?)
  `);
  stmt.run(version, description);
}

/**
 * Migration v1: Initial schema
 * This migration creates all the base tables
 */
function migrationV1(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS message_sets (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      messages TEXT NOT NULL,
      created_at INTEGER NOT NULL DEFAULT (unixepoch()),
      updated_at INTEGER NOT NULL DEFAULT (unixepoch())
    );

    CREATE TABLE IF NOT EXISTS scheduled_messages (
      id TEXT PRIMARY KEY,
      contact_ids TEXT NOT NULL,
      messages TEXT NOT NULL,
      scheduled_time INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      sent_time INTEGER,
      error TEXT,
      results TEXT,
      created_at INTEGER NOT NULL DEFAULT (unixepoch())
    );

    CREATE TABLE IF NOT EXISTS send_logs (
      id TEXT PRIMARY KEY,
      contact_id TEXT NOT NULL,
      message_set_id TEXT,
      status TEXT NOT NULL,
      error TEXT,
      sent_at INTEGER NOT NULL DEFAULT (unixepoch())
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at INTEGER NOT NULL DEFAULT (unixepoch())
    );

    CREATE INDEX IF NOT EXISTS idx_scheduled_status ON scheduled_messages(status, scheduled_time);
    CREATE INDEX IF NOT EXISTS idx_send_logs_contact ON send_logs(contact_id, sent_at);
  `);
}

/**
 * Run all pending migrations
 */
function runMigrations(db) {
  createMigrationsTable(db);
  
  const currentVersion = getCurrentSchemaVersion(db);
  const targetVersion = CURRENT_SCHEMA_VERSION;
  
  if (currentVersion >= targetVersion) {
    return; // Already up to date
  }
  
  // Run migrations in order
  for (let version = currentVersion + 1; version <= targetVersion; version++) {
    try {
      switch (version) {
        case 1:
          migrationV1(db);
          recordMigration(db, 1, 'Initial schema with message_sets, scheduled_messages, send_logs, app_settings');
          break;
        // Add future migrations here:
        // case 2:
        //   migrationV2(db);
        //   recordMigration(db, 2, 'Description of migration v2');
        //   break;
        default:
          throw new Error(`Unknown migration version: ${version}`);
      }
    } catch (error) {
      throw new Error(`Migration ${version} failed: ${error.message}`);
    }
  }
}

module.exports = {
  runMigrations,
  getCurrentSchemaVersion,
  CURRENT_SCHEMA_VERSION,
};

