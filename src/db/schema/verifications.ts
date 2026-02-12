import { sqliteTable, text } from "drizzle-orm/sqlite-core";

import { baseColumns, standardTimestamp } from "../types";

// BetterAuth verifications table
// Used for email verification, password reset, etc.
export const verifications = sqliteTable("verifications", {
  ...baseColumns,
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: standardTimestamp("expires_at").notNull(),
});

export type Verification = typeof verifications.$inferSelect;
export type NewVerification = typeof verifications.$inferInsert;
