import { faker } from "@faker-js/faker";
import { Factory } from "fishery";

import { db, verifications } from "~/db/client";

type VerificationInsert = typeof verifications.$inferInsert;
type VerificationSelect = typeof verifications.$inferSelect;

/**
 * Factory for creating Verification records with Drizzle ORM
 *
 * @example
 * const verification = await verificationFactory.create({
 *   identifier: "user@example.com",
 * });
 */
export const verificationFactory = Factory.define<
  VerificationInsert,
  any,
  VerificationSelect
>(({ onCreate }) => {
  onCreate(async (verification) => {
    const [created] = await db
      .insert(verifications)
      .values(verification)
      .returning();
    return created;
  });

  return {
    identifier: faker.internet.email(),
    value: faker.string.alphanumeric({ length: 32 }),
    expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000), // 24 hours from now
  };
});
