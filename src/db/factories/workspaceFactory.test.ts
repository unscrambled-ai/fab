/**
 * @vitest-environment node
 */

import { eq } from "drizzle-orm";

import { db, workspaces, User, Repo } from "~/db/client";

import { repoFactory } from "./repoFactory";
import { userFactory } from "./userFactory";
import { workspaceFactory } from "./workspaceFactory";

describe("workspaceFactory", () => {
  let user: User;
  let repo: Repo;

  beforeEach(async () => {
    user = await userFactory.create();
    repo = await repoFactory.create({ userId: user.id });
  });

  test("should create a workspace record with defaults", async () => {
    const workspace = await workspaceFactory.create({
      userId: user.id,
    });

    expect(workspace.id).toBeDefined();
    expect(workspace.createdAt).toBeDefined();
    expect(workspace.userId).toBe(user.id);
    expect(workspace.repoId).toBeNull();
    expect(workspace.name).toBeDefined();
    expect(workspace.prompt).toBeDefined();
    expect(workspace.status).toBe("stopped");
    expect(workspace.archivedAt).toBeNull();
  });

  test("should create a workspace record with a repo", async () => {
    const workspace = await workspaceFactory.create({
      userId: user.id,
      repoId: repo.id,
    });

    expect(workspace.repoId).toBe(repo.id);
  });

  test("should create a workspace record with custom values", async () => {
    const workspace = await workspaceFactory.create({
      userId: user.id,
      name: "my-workspace",
      status: "running",
    });

    expect(workspace.name).toBe("my-workspace");
    expect(workspace.status).toBe("running");
  });

  test("should create an archived workspace", async () => {
    const archivedAt = new Date();
    const workspace = await workspaceFactory.create({
      userId: user.id,
      archivedAt,
    });

    expect(workspace.archivedAt).toEqual(archivedAt);
  });

  test("should create multiple workspace records", async () => {
    const workspaceList = [];
    for (let i = 0; i < 3; i++) {
      const workspace = await workspaceFactory.create({
        userId: user.id,
        name: `workspace-${i}`,
      });
      workspaceList.push(workspace);
    }

    expect(workspaceList.length).toBe(3);

    // Verify each workspace exists and has unique IDs
    const ids = workspaceList.map((w) => w.id);
    const uniqueIds = new Set(ids);
    expect(uniqueIds.size).toBe(3);
  });

  test("should verify record exists in database", async () => {
    const workspace = await workspaceFactory.create({
      userId: user.id,
    });

    const result = await db
      .select()
      .from(workspaces)
      .where(eq(workspaces.id, workspace.id));

    expect(result.length).toBe(1);
    expect(result[0].id).toBe(workspace.id);
    expect(result[0].userId).toBe(user.id);
  });
});
