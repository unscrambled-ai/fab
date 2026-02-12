/**
 * @vitest-environment node
 */

import { eq } from "drizzle-orm";

import { db, verifications } from "~/db/client";

import { verificationFactory } from "./verificationFactory";

describe("verificationFactory", () => {
  test("should create a verification record with defaults", async () => {
    const verification = await verificationFactory.create();

    expect(verification.id).toBeDefined();
    expect(verification.createdAt).toBeDefined();
    expect(verification.identifier).toBeDefined();
    expect(verification.value).toBeDefined();
    expect(verification.expiresAt).toBeDefined();
  });

  test("should create a verification record with custom values", async () => {
    const verification = await verificationFactory.create({
      identifier: "test@example.com",
      value: "custom-verification-code",
    });

    expect(verification.identifier).toBe("test@example.com");
    expect(verification.value).toBe("custom-verification-code");
  });

  test("should create multiple verification records", async () => {
    const verificationList = await verificationFactory.createList(3);

    expect(verificationList.length).toBe(3);

    // Verify each verification exists and has unique IDs
    const ids = verificationList.map((v) => v.id);
    const uniqueIds = new Set(ids);
    expect(uniqueIds.size).toBe(3);
  });

  test("should verify record exists in database", async () => {
    const verification = await verificationFactory.create();

    const result = await db
      .select()
      .from(verifications)
      .where(eq(verifications.id, verification.id));

    expect(result.length).toBe(1);
    expect(result[0].id).toBe(verification.id);
  });
});
