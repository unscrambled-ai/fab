/**
 * @vitest-environment node
 */

import { eq } from "drizzle-orm";

import { db, users } from "~/db/client";

import { userFactory } from "./userFactory";

describe("userFactory", () => {
  test("should create a user record with defaults", async () => {
    const user = await userFactory.create();

    expect(user.id).toBeDefined();
    expect(user.createdAt).toBeDefined();
    expect(user.updatedAt).toBeDefined();
    expect(user.email).toBeDefined();
    expect(user.emailVerified).toBe(true);
  });

  test("should create a user record with custom values", async () => {
    const user = await userFactory.create({
      email: "custom@example.com",
      name: "Custom User",
    });

    expect(user.email).toBe("custom@example.com");
    expect(user.name).toBe("Custom User");
  });

  test("should create multiple user records", async () => {
    const userList = await userFactory.createList(3);

    expect(userList.length).toBe(3);

    // Verify each user exists and has unique IDs
    const ids = userList.map((u) => u.id);
    const uniqueIds = new Set(ids);
    expect(uniqueIds.size).toBe(3);
  });

  test("should verify timestamps are set correctly", async () => {
    const user = await userFactory.create();

    const result = await db.select().from(users).where(eq(users.id, user.id));

    expect(result.length).toBe(1);
    expect(result[0].createdAt).toBeDefined();
    expect(result[0].createdAt).toBeInstanceOf(Date);
    expect(result[0].updatedAt).toBeDefined();
    expect(result[0].updatedAt).toBeInstanceOf(Date);
  });
});
