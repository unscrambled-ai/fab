import { sqliteTable, text } from "drizzle-orm/sqlite-core";

import { baseColumns, standardTimestamp } from "../types";

import { users } from "./users";

// BetterAuth sessions table
// Note: This is separate from sessions (agent sessions)
export const authSessions = sqliteTable("auth_sessions", {
  ...baseColumns,
  expiresAt: standardTimestamp("expires_at").notNull(),
  token: text("token").notNull().unique(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
});

export type AuthSession = typeof authSessions.$inferSelect;
export type NewAuthSession = typeof authSessions.$inferInsert;
