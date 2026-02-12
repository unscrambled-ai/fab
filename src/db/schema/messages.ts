import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

import { baseColumns } from "../types";

import { sessions } from "./sessions";

export const messages = sqliteTable("messages", {
  ...baseColumns,
  sessionId: text("session_id")
    .references(() => sessions.id, { onDelete: "cascade" })
    .notNull(),
  role: text("role").notNull(), // 'user', 'assistant', 'system', 'tool'
  content: text("content").notNull(),
  toolName: text("tool_name"),
  toolResult: text("tool_result", { mode: "json" }),
  tokensUsed: integer("tokens_used"),
});

export type Message = typeof messages.$inferSelect;
export type NewMessage = typeof messages.$inferInsert;

export const MESSAGE_ROLES = ["user", "assistant", "system", "tool"] as const;
export type MessageRole = (typeof MESSAGE_ROLES)[number];
