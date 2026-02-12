import { faker } from "@faker-js/faker";
import { Factory } from "fishery";

import { db, apiKeys } from "~/db/client";
import { generateApiKey } from "~/lib/apiKey";

type ApiKeyInsert = typeof apiKeys.$inferInsert;
type ApiKeySelect = typeof apiKeys.$inferSelect;

/**
 * Factory for creating ApiKey records with Drizzle ORM
 *
 * @example
 * const user = await userFactory.create();
 * const apiKey = await apiKeyFactory.create({ userId: user.id });
 */
export const apiKeyFactory = Factory.define<ApiKeyInsert, any, ApiKeySelect>(
  ({ onCreate }) => {
    const { prefix, hash } = generateApiKey();

    onCreate(async (apiKey) => {
      const [created] = await db.insert(apiKeys).values(apiKey).returning();
      return created;
    });

    return {
      userId: "00000000-0000-0000-0000-000000000000", // Must be provided
      name: faker.string.alphanumeric(10),
      keyHash: hash,
      keyPrefix: prefix,
      lastUsedAt: null,
      expiresAt: null,
    };
  },
);
