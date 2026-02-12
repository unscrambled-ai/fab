import { faker } from "@faker-js/faker";
import { Factory } from "fishery";

import { db, accounts } from "~/db/client";

type AccountInsert = typeof accounts.$inferInsert;
type AccountSelect = typeof accounts.$inferSelect;

/**
 * Factory for creating Account records with Drizzle ORM
 *
 * @example
 * const user = await userFactory.create();
 * const account = await accountFactory.create({ userId: user.id });
 */
export const accountFactory = Factory.define<AccountInsert, any, AccountSelect>(
  ({ onCreate }) => {
    onCreate(async (account) => {
      const [created] = await db.insert(accounts).values(account).returning();
      return created;
    });

    return {
      accountId: faker.string.uuid(),
      providerId: "credential",
      userId: "00000000-0000-0000-0000-000000000000", // Must be provided
      accessToken: null,
      refreshToken: null,
      idToken: null,
      accessTokenExpiresAt: null,
      refreshTokenExpiresAt: null,
      scope: null,
      password: faker.internet.password({ length: 20 }),
    };
  },
);
