import { sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

import { baseColumns, standardTimestamp } from "../types";

import { users } from "./users";

export const repos = sqliteTable(
  "repos",
  {
    ...baseColumns,
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    githubUrl: text("github_url").notNull(),
    defaultBranch: text("default_branch").default("main"),
    dockerfilePath: text("dockerfile_path").default("./Dockerfile"),
    ecrImageUri: text("ecr_image_uri"),
    imageBuildStatus: text("image_build_status"), // 'building', 'ready', 'failed'
    lastImageBuildAt: standardTimestamp("last_image_build_at"),
  },
  (table) => [
    uniqueIndex("repos_user_id_name_idx").on(table.userId, table.name),
  ],
);

export type Repo = typeof repos.$inferSelect;
export type NewRepo = typeof repos.$inferInsert;
