import { sqliteTable, text } from "drizzle-orm/sqlite-core";

import { baseColumns, standardTimestamp } from "../types";

import { users } from "./users";

export const apiKeys = sqliteTable("api_keys", {
  ...baseColumns,
  userId: text("user_id")
    .references(() => users.id, { onDelete: "cascade" })
    .notNull(),
  name: text("name").notNull(),
  keyHash: text("key_hash").notNull(),
  keyPrefix: text("key_prefix").notNull(), // "fab_" + first 8 chars for identification
  lastUsedAt: standardTimestamp("last_used_at"),
  expiresAt: standardTimestamp("expires_at"),
});

export type ApiKey = typeof apiKeys.$inferSelect;
export type NewApiKey = typeof apiKeys.$inferInsert;
