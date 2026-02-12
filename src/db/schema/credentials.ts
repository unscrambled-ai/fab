import { sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

import { baseColumns, encryptedText } from "../types";

import { users } from "./users";

/**
 * Stores encrypted credentials for users.
 * Currently supports GitHub tokens for repository access.
 */
export const credentials = sqliteTable(
  "credentials",
  {
    ...baseColumns,
    userId: text("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    // Type of credential: 'github_token', etc.
    type: text("type").notNull(),
    // Credential value (auto-encrypted at rest)
    encryptedValue: encryptedText("encrypted_value").notNull(),
    // Optional label for the credential
    label: text("label"),
  },
  (table) => [
    // One credential of each type per user
    uniqueIndex("credentials_user_id_type_idx").on(table.userId, table.type),
  ],
);

export type Credential = typeof credentials.$inferSelect;
export type NewCredential = typeof credentials.$inferInsert;

export const CREDENTIAL_TYPES = ["github_token", "anthropic_api_key"] as const;
export type CredentialType = (typeof CREDENTIAL_TYPES)[number];
