/**
 * @vitest-environment node
 */

import { eq } from "drizzle-orm";

import { db, authSessions, User } from "~/db/client";

import { authSessionFactory } from "./authSessionFactory";
import { userFactory } from "./userFactory";

describe("authSessionFactory", () => {
  let user: User;

  beforeEach(async () => {
    user = await userFactory.create();
  });

  test("should create an auth session record with defaults", async () => {
    const authSession = await authSessionFactory.create({ userId: user.id });

    expect(authSession.id).toBeDefined();
    expect(authSession.createdAt).toBeDefined();
    expect(authSession.userId).toBe(user.id);
    expect(authSession.token).toBeDefined();
    expect(authSession.expiresAt).toBeDefined();
  });

  test("should create an auth session record with custom values", async () => {
    const customToken = "custom-session-token";
    const authSession = await authSessionFactory.create({
      userId: user.id,
      token: customToken,
    });

    expect(authSession.token).toBe(customToken);
  });

  test("should create multiple auth session records", async () => {
    const sessionList = [];
    for (let i = 0; i < 3; i++) {
      const session = await authSessionFactory.create({ userId: user.id });
      sessionList.push(session);
    }

    expect(sessionList.length).toBe(3);

    // Verify each session exists and has unique IDs
    const ids = sessionList.map((s) => s.id);
    const uniqueIds = new Set(ids);
    expect(uniqueIds.size).toBe(3);
  });

  test("should verify record exists in database", async () => {
    const authSession = await authSessionFactory.create({ userId: user.id });

    const result = await db
      .select()
      .from(authSessions)
      .where(eq(authSessions.id, authSession.id));

    expect(result.length).toBe(1);
    expect(result[0].id).toBe(authSession.id);
    expect(result[0].userId).toBe(user.id);
  });
});
