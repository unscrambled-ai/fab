import { faker } from "@faker-js/faker";
import { Factory } from "fishery";

import { db, workspaces } from "~/db/client";

type WorkspaceInsert = typeof workspaces.$inferInsert;
type WorkspaceSelect = typeof workspaces.$inferSelect;

/**
 * Factory for creating Workspace records with Drizzle ORM
 *
 * @example
 * const user = await userFactory.create();
 * const repo = await repoFactory.create({ userId: user.id });
 * const workspace = await workspaceFactory.create({ userId: user.id, repoId: repo.id });
 */
export const workspaceFactory = Factory.define<
  WorkspaceInsert,
  any,
  WorkspaceSelect
>(({ onCreate }) => {
  onCreate(async (workspace) => {
    const [created] = await db.insert(workspaces).values(workspace).returning();
    return created;
  });

  return {
    userId: "00000000-0000-0000-0000-000000000000", // Must be provided
    repoId: null,
    name: faker.helpers.slugify(faker.lorem.words(2)).toLowerCase(),
    prompt: faker.lorem.sentence(),
    status: "stopped",
    baseBranch: "main",
    workingBranch: null,
    previewUrl: null,
    opencodeServerUrl: null,
    ecsTaskArn: null,
    startedAt: null,
    stoppedAt: null,
    errorMessage: null,
    archivedAt: null,
  };
});
