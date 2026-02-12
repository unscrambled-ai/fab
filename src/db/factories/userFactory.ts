import { faker } from "@faker-js/faker";
import { Factory } from "fishery";

import { db, users } from "~/db/client";

type UserInsert = typeof users.$inferInsert;
type UserSelect = typeof users.$inferSelect;

/**
 * Factory for creating User records with Drizzle ORM
 */
export const userFactory = Factory.define<UserInsert, any, UserSelect>(
  ({ onCreate }) => {
    onCreate(async (user) => {
      const [created] = await db.insert(users).values(user).returning();
      return created;
    });

    return {
      name: faker.person.fullName(),
      email: faker.internet.email(),
      emailVerified: true,
      image: null,
    };
  },
);
