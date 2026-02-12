import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";

import { getEnv } from "~/lib/env";

import * as schema from "./schema";

// Check if we're in Next.js build phase (static analysis/page collection)
// During build, we don't have access to runtime secrets
const isBuildPhase = process.env.NEXT_PHASE === "phase-production-build";

function createDbClient() {
  // During build phase, return an in-memory database
  // This allows Next.js to analyze the code without requiring a real database file
  if (isBuildPhase) {
    const sqlite = new Database(":memory:");
    return drizzle(sqlite, { schema });
  }

  const env = getEnv();

  const sqlite = new Database(env.FAB_DATABASE_PATH);

  // Enable WAL mode for better concurrent read performance
  sqlite.pragma("journal_mode = WAL");
  // Enable foreign keys (off by default in SQLite)
  sqlite.pragma("foreign_keys = ON");

  return drizzle(sqlite, { schema });
}

export const db = createDbClient();

export * from "./schema";
