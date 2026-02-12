import { faker } from "@faker-js/faker";
import { Factory } from "fishery";

import { db, credentials } from "~/db/client";

type CredentialInsert = typeof credentials.$inferInsert;
type CredentialSelect = typeof credentials.$inferSelect;

/**
 * Factory for creating Credential records with Drizzle ORM
 *
 * @example
 * const user = await userFactory.create();
 * const credential = await credentialFactory.create({
 *   userId: user.id,
 *   type: "github_token",
 * });
 */
export const credentialFactory = Factory.define<
  CredentialInsert,
  any,
  CredentialSelect
>(({ onCreate }) => {
  onCreate(async (credential) => {
    const [created] = await db
      .insert(credentials)
      .values(credential)
      .returning();
    return created;
  });

  // Generate a fake token (auto-encrypted by encryptedText type)
  const fakeToken = `ghp_${faker.string.alphanumeric(36)}`;

  return {
    userId: "00000000-0000-0000-0000-000000000000", // Must be provided
    type: "github_token",
    encryptedValue: fakeToken,
    label: "Test GitHub Token",
  };
});
