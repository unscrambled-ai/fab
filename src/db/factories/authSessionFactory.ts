import { faker } from "@faker-js/faker";
import { Factory } from "fishery";

import { db, authSessions } from "~/db/client";

type AuthSessionInsert = typeof authSessions.$inferInsert;
type AuthSessionSelect = typeof authSessions.$inferSelect;

/**
 * Factory for creating AuthSession records with Drizzle ORM
 *
 * @example
 * const user = await userFactory.create();
 * const authSession = await authSessionFactory.create({ userId: user.id });
 */
export const authSessionFactory = Factory.define<
  AuthSessionInsert,
  any,
  AuthSessionSelect
>(({ onCreate }) => {
  onCreate(async (authSession) => {
    const [created] = await db
      .insert(authSessions)
      .values(authSession)
      .returning();
    return created;
  });

  return {
    expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // 7 days from now
    token: faker.string.alphanumeric({ length: 64 }),
    ipAddress: faker.internet.ip(),
    userAgent: faker.internet.userAgent(),
    userId: "00000000-0000-0000-0000-000000000000", // Must be provided
  };
});
