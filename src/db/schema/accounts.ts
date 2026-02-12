import { sqliteTable, text } from "drizzle-orm/sqlite-core";

import { baseColumns, standardTimestamp } from "../types";

import { users } from "./users";

// BetterAuth accounts table
// Stores credentials (password) and OAuth provider info
export const accounts = sqliteTable("accounts", {
  ...baseColumns,
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(), // "credential" for email/password
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: standardTimestamp("access_token_expires_at"),
  refreshTokenExpiresAt: standardTimestamp("refresh_token_expires_at"),
  scope: text("scope"),
  password: text("password"), // Hashed password for credential provider
});

export type Account = typeof accounts.$inferSelect;
export type NewAccount = typeof accounts.$inferInsert;
