/**
 * @vitest-environment node
 */

import { eq } from "drizzle-orm";

import { db, apiKeys, User } from "~/db/client";

import { apiKeyFactory } from "./apiKeyFactory";
import { userFactory } from "./userFactory";

describe("apiKeyFactory", () => {
  let user: User;

  beforeEach(async () => {
    user = await userFactory.create();
  });

  test("should create an api key record with defaults", async () => {
    const apiKey = await apiKeyFactory.create({ userId: user.id });

    expect(apiKey.id).toBeDefined();
    expect(apiKey.createdAt).toBeDefined();
    expect(apiKey.userId).toBe(user.id);
    expect(apiKey.name).toBeDefined();
    expect(apiKey.keyHash).toBeDefined();
    expect(apiKey.keyPrefix).toBeDefined();
    expect(apiKey.keyPrefix.startsWith("fab_")).toBe(true);
  });

  test("should create an api key record with custom values", async () => {
    const apiKey = await apiKeyFactory.create({
      userId: user.id,
      name: "Production Key",
    });

    expect(apiKey.name).toBe("Production Key");
  });

  test("should create an api key with expiration", async () => {
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000); // 30 days
    const apiKey = await apiKeyFactory.create({
      userId: user.id,
      expiresAt,
    });

    expect(apiKey.expiresAt).toBeDefined();
    expect(apiKey.expiresAt?.getTime()).toBe(expiresAt.getTime());
  });

  test("should create multiple api key records", async () => {
    const apiKeyList = [];
    for (let i = 0; i < 3; i++) {
      const apiKey = await apiKeyFactory.create({ userId: user.id });
      apiKeyList.push(apiKey);
    }

    expect(apiKeyList.length).toBe(3);

    // Verify each api key exists and has unique IDs
    const ids = apiKeyList.map((k) => k.id);
    const uniqueIds = new Set(ids);
    expect(uniqueIds.size).toBe(3);
  });

  test("should verify record exists in database", async () => {
    const apiKey = await apiKeyFactory.create({ userId: user.id });

    const result = await db
      .select()
      .from(apiKeys)
      .where(eq(apiKeys.id, apiKey.id));

    expect(result.length).toBe(1);
    expect(result[0].id).toBe(apiKey.id);
    expect(result[0].userId).toBe(user.id);
  });
});
