import {
  sqliteTable,
  text,
  uniqueIndex,
  integer,
} from "drizzle-orm/sqlite-core";

import { baseColumns, encryptedText, standardTimestamp } from "../types";

import { repos } from "./repos";
import { users } from "./users";

// Available AI models for workspaces
// Model IDs follow OpenCode format: provider/model-id
// See https://opencode.ai/docs/models/ for available models
export const AI_MODELS = [
  {
    id: "anthropic/claude-opus-4-5",
    label: "Claude Opus 4.5",
    alias: "opus",
  },
  {
    id: "anthropic/claude-sonnet-4-5",
    label: "Claude Sonnet 4.5",
    alias: "sonnet",
  },
] as const;

export type AIModelId = (typeof AI_MODELS)[number]["id"];
export type AIModelAlias = (typeof AI_MODELS)[number]["alias"];
export const DEFAULT_AI_MODEL: AIModelId = "anthropic/claude-opus-4-5";

export const workspaces = sqliteTable(
  "workspaces",
  {
    ...baseColumns,
    userId: text("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    repoId: text("repo_id").references(() => repos.id, { onDelete: "cascade" }),
    repoUrl: text("repo_url"), // GitHub repo URL (for CLI-created workspaces without repo entity)
    name: text("name").notNull(),
    prompt: text("prompt").notNull(),
    status: text("status").notNull(), // 'starting', 'running', 'stopped', 'failed'
    model: text("model"), // AI model to use for OpenCode (default applied at application layer)
    baseBranch: text("base_branch").default("main"),
    workingBranch: text("working_branch"),
    prUrl: text("pr_url"), // GitHub PR URL once created
    prNumber: integer("pr_number"), // PR number for easier lookup
    lastCiStatus: text("last_ci_status"), // 'pending', 'success', 'failure', 'error'
    lastCheckedAt: standardTimestamp("last_checked_at"), // Last time we checked CI/comments
    lastReportedCiFailures: text("last_reported_ci_failures"), // JSON array of check names we've reported failures for
    lastReportedCommitSha: text("last_reported_commit_sha"), // Commit SHA we last reported CI failures on
    lastReportedCommentId: integer("last_reported_comment_id"), // Last comment ID we've reported
    previewUrl: text("preview_url"),
    opencodeServerUrl: text("opencode_server_url"),
    opencodePort: integer("opencode_port"),
    opencodePassword: encryptedText("opencode_password"), // Password for OpenCode server authentication (auto-encrypted)
    activeSessionId: text("active_session_id"), // Current OpenCode session ID for reconnection
    ecsTaskArn: text("ecs_task_arn"),
    startedAt: standardTimestamp("started_at"),
    stoppedAt: standardTimestamp("stopped_at"),
    errorMessage: text("error_message"),
    vmLogs: text("vm_logs"), // Container build/setup logs
    servers: text("servers"), // JSON string: [{name, description, internalPort, externalPort, url}]
    archivedAt: standardTimestamp("archived_at"),
  },
  (table) => [
    uniqueIndex("workspaces_user_id_name_idx").on(table.userId, table.name),
  ],
);

export type Workspace = typeof workspaces.$inferSelect;
export type NewWorkspace = typeof workspaces.$inferInsert;

export const WORKSPACE_STATUSES = [
  "starting",
  "running",
  "stopped",
  "failed",
] as const;

export type WorkspaceStatus = (typeof WORKSPACE_STATUSES)[number];

export interface WorkspaceServer {
  name: string;
  description?: string;
  internalPort: number;
  externalPort: number;
  url: string;
}
