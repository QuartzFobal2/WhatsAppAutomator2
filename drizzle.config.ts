import { defineConfig } from "drizzle-kit";
import path from "path";

// Note: This project uses SQLite via better-sqlite3, not PostgreSQL
// The drizzle.config.ts is primarily for type generation
// The actual database is initialized in electron/database-wrapper.cjs
// Migrations are handled by electron/migrations.js

export default defineConfig({
  out: "./migrations",
  schema: "./shared/db/schema.ts", // Use the actual SQLite schema
  dialect: "sqlite",
  dbCredentials: {
    url: "./whatsapp-automation.db", // Placeholder - actual path is set at runtime
  },
  // For SQLite, we don't need a connection string at build time
  // The database is created at runtime in the user data directory
});
