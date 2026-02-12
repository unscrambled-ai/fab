import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

import { baseColumns, standardTimestamp } from "../types";

import { repos } from "./repos";
import { users } from "./users";

export const sessions = sqliteTable("sessions", {
  ...baseColumns,
  userId: text("user_id")
    .references(() => users.id, { onDelete: "cascade" })
    .notNull(),
  repoId: text("repo_id")
    .references(() => repos.id, { onDelete: "cascade" })
    .notNull(),
  status: text("status").notNull(), // 'pending', 'starting', 'running', 'completed', 'failed', 'cancelled'
  prompt: text("prompt").notNull(),
  baseBranch: text("base_branch").default("main"),
  workingBranch: text("working_branch"),
  prUrl: text("pr_url"),
  prNumber: integer("pr_number"),
  ecsTaskArn: text("ecs_task_arn"),
  startedAt: standardTimestamp("started_at"),
  completedAt: standardTimestamp("completed_at"),
  errorMessage: text("error_message"),
});

export type Session = typeof sessions.$inferSelect;
export type NewSession = typeof sessions.$inferInsert;

export const SESSION_STATUSES = [
  "pending",
  "starting",
  "running",
  "completed",
  "failed",
  "cancelled",
] as const;

export type SessionStatus = (typeof SESSION_STATUSES)[number];
