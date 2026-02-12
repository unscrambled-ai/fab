/**
 * @vitest-environment node
 */

import { eq } from "drizzle-orm";

import { db, repos, User } from "~/db/client";

import { repoFactory } from "./repoFactory";
import { userFactory } from "./userFactory";

describe("repoFactory", () => {
  let user: User;

  beforeEach(async () => {
    user = await userFactory.create();
  });

  test("should create a repo record with defaults", async () => {
    const repo = await repoFactory.create({ userId: user.id });

    expect(repo.id).toBeDefined();
    expect(repo.createdAt).toBeDefined();
    expect(repo.userId).toBe(user.id);
    expect(repo.name).toBeDefined();
    expect(repo.githubUrl).toBeDefined();
    expect(repo.defaultBranch).toBe("main");
  });

  test("should create a repo record with custom values", async () => {
    const repo = await repoFactory.create({
      userId: user.id,
      name: "my-project",
      githubUrl: "https://github.com/myuser/my-project",
    });

    expect(repo.name).toBe("my-project");
    expect(repo.githubUrl).toBe("https://github.com/myuser/my-project");
  });

  test("should create multiple repo records", async () => {
    const repoList = [];
    for (let i = 0; i < 3; i++) {
      const repo = await repoFactory.create({
        userId: user.id,
        name: `repo-${i}`,
      });
      repoList.push(repo);
    }

    expect(repoList.length).toBe(3);

    // Verify each repo exists and has unique IDs
    const ids = repoList.map((r) => r.id);
    const uniqueIds = new Set(ids);
    expect(uniqueIds.size).toBe(3);
  });

  test("should verify record exists in database", async () => {
    const repo = await repoFactory.create({ userId: user.id });

    const result = await db.select().from(repos).where(eq(repos.id, repo.id));

    expect(result.length).toBe(1);
    expect(result[0].id).toBe(repo.id);
    expect(result[0].userId).toBe(user.id);
  });
});
