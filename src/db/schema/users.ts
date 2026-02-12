import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

import { baseColumns } from "../types";

// BetterAuth users table
// Note: BetterAuth manages this table - password is stored in accounts
export const users = sqliteTable("users", {
  ...baseColumns,
  name: text("name"),
  email: text("email").notNull().unique(),
  emailVerified: integer("email_verified", { mode: "boolean" })
    .default(false)
    .notNull(),
  image: text("image"),
});

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
