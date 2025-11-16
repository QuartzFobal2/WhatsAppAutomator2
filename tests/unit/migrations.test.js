// Unit tests for electron/migrations.js
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const Database = require('better-sqlite3');

describe('migrations.js', () => {
  let db;
  let migrations;

  beforeEach(() => {
    // Create in-memory database for testing
    db = new Database(':memory:');
    db.pragma('journal_mode = WAL');
    
    // Import migrations module
    migrations = require('../../electron/migrations.js');
  });

  afterEach(() => {
    if (db) {
      db.close();
    }
  });

  describe('getCurrentSchemaVersion', () => {
    it('should return 0 for new database', () => {
      const version = migrations.getCurrentSchemaVersion(db);
      expect(version).toBe(0);
    });

    it('should return current version after migration', () => {
      migrations.runMigrations(db);
      const version = migrations.getCurrentSchemaVersion(db);
      expect(version).toBe(migrations.CURRENT_SCHEMA_VERSION);
    });
  });

  describe('runMigrations', () => {
    it('should create schema_migrations table', () => {
      migrations.runMigrations(db);
      
      const table = db.prepare(`
        SELECT name FROM sqlite_master 
        WHERE type='table' AND name='schema_migrations'
      `).get();
      
      expect(table).toBeTruthy();
    });

    it('should create all base tables', () => {
      migrations.runMigrations(db);
      
      const tables = db.prepare(`
        SELECT name FROM sqlite_master 
        WHERE type='table' 
        ORDER BY name
      `).all();
      
      const tableNames = tables.map(t => t.name);
      expect(tableNames).toContain('message_sets');
      expect(tableNames).toContain('scheduled_messages');
      expect(tableNames).toContain('send_logs');
      expect(tableNames).toContain('app_settings');
      expect(tableNames).toContain('schema_migrations');
    });

    it('should be idempotent', () => {
      // Run migrations twice
      migrations.runMigrations(db);
      migrations.runMigrations(db);
      
      // Should still have correct version
      const version = migrations.getCurrentSchemaVersion(db);
      expect(version).toBe(migrations.CURRENT_SCHEMA_VERSION);
      
      // Should have only one migration record
      const records = db.prepare('SELECT * FROM schema_migrations').all();
      expect(records.length).toBe(1);
    });

    it('should record migration in schema_migrations table', () => {
      migrations.runMigrations(db);
      
      const records = db.prepare('SELECT * FROM schema_migrations').all();
      expect(records.length).toBeGreaterThan(0);
      expect(records[0].version).toBe(1);
      expect(records[0].description).toBeTruthy();
    });

    it('should create indexes', () => {
      migrations.runMigrations(db);
      
      const indexes = db.prepare(`
        SELECT name FROM sqlite_master 
        WHERE type='index'
      `).all();
      
      const indexNames = indexes.map(i => i.name);
      expect(indexNames).toContain('idx_scheduled_status');
      expect(indexNames).toContain('idx_send_logs_contact');
    });
  });
});
