/**
 * @vitest-environment node
 */

import { eq } from "drizzle-orm";

import { db, accounts, User } from "~/db/client";

import { accountFactory } from "./accountFactory";
import { userFactory } from "./userFactory";

describe("accountFactory", () => {
  let user: User;

  beforeEach(async () => {
    user = await userFactory.create();
  });

  test("should create an account record with defaults", async () => {
    const account = await accountFactory.create({ userId: user.id });

    expect(account.id).toBeDefined();
    expect(account.createdAt).toBeDefined();
    expect(account.userId).toBe(user.id);
    expect(account.providerId).toBe("credential");
  });

  test("should create an account record with custom values", async () => {
    const account = await accountFactory.create({
      userId: user.id,
      providerId: "github",
      accessToken: "test-token",
    });

    expect(account.providerId).toBe("github");
    expect(account.accessToken).toBe("test-token");
  });

  test("should create multiple account records", async () => {
    const accountList = [];
    for (let i = 0; i < 3; i++) {
      const account = await accountFactory.create({ userId: user.id });
      accountList.push(account);
    }

    expect(accountList.length).toBe(3);

    // Verify each account exists and has unique IDs
    const ids = accountList.map((a) => a.id);
    const uniqueIds = new Set(ids);
    expect(uniqueIds.size).toBe(3);
  });

  test("should verify record exists in database", async () => {
    const account = await accountFactory.create({ userId: user.id });

    const result = await db
      .select()
      .from(accounts)
      .where(eq(accounts.id, account.id));

    expect(result.length).toBe(1);
    expect(result[0].id).toBe(account.id);
    expect(result[0].userId).toBe(user.id);
  });
});
