/**
 * @vitest-environment node
 */

import { eq } from "drizzle-orm";

import { db, sessions, User, Repo } from "~/db/client";

import { repoFactory } from "./repoFactory";
import { sessionFactory } from "./sessionFactory";
import { userFactory } from "./userFactory";

describe("sessionFactory", () => {
  let user: User;
  let repo: Repo;

  beforeEach(async () => {
    user = await userFactory.create();
    repo = await repoFactory.create({ userId: user.id });
  });

  test("should create a session record with defaults", async () => {
    const session = await sessionFactory.create({
      userId: user.id,
      repoId: repo.id,
    });

    expect(session.id).toBeDefined();
    expect(session.createdAt).toBeDefined();
    expect(session.userId).toBe(user.id);
    expect(session.repoId).toBe(repo.id);
    expect(session.status).toBe("pending");
    expect(session.prompt).toBeDefined();
  });

  test("should create a session record with custom values", async () => {
    const session = await sessionFactory.create({
      userId: user.id,
      repoId: repo.id,
      status: "running",
      prompt: "Fix the bug in the login page",
    });

    expect(session.status).toBe("running");
    expect(session.prompt).toBe("Fix the bug in the login page");
  });

  test("should create multiple session records", async () => {
    const sessionList = [];
    for (let i = 0; i < 3; i++) {
      const session = await sessionFactory.create({
        userId: user.id,
        repoId: repo.id,
      });
      sessionList.push(session);
    }

    expect(sessionList.length).toBe(3);

    // Verify each session exists and has unique IDs
    const ids = sessionList.map((s) => s.id);
    const uniqueIds = new Set(ids);
    expect(uniqueIds.size).toBe(3);
  });

  test("should verify record exists in database", async () => {
    const session = await sessionFactory.create({
      userId: user.id,
      repoId: repo.id,
    });

    const result = await db
      .select()
      .from(sessions)
      .where(eq(sessions.id, session.id));

    expect(result.length).toBe(1);
    expect(result[0].id).toBe(session.id);
    expect(result[0].userId).toBe(user.id);
    expect(result[0].repoId).toBe(repo.id);
  });
});
