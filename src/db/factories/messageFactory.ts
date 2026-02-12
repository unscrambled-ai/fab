import { faker } from "@faker-js/faker";
import { Factory } from "fishery";

import { db, messages } from "~/db/client";

type MessageInsert = typeof messages.$inferInsert;
type MessageSelect = typeof messages.$inferSelect;

/**
 * Factory for creating Message records with Drizzle ORM
 *
 * @example
 * const user = await userFactory.create();
 * const repo = await repoFactory.create({ userId: user.id });
 * const session = await sessionFactory.create({ userId: user.id, repoId: repo.id });
 * const message = await messageFactory.create({ sessionId: session.id });
 */
export const messageFactory = Factory.define<MessageInsert, any, MessageSelect>(
  ({ onCreate }) => {
    onCreate(async (message) => {
      const [created] = await db.insert(messages).values(message).returning();
      return created;
    });

    return {
      sessionId: "00000000-0000-0000-0000-000000000000", // Must be provided
      role: "user",
      content: faker.lorem.paragraph(),
      toolName: null,
      toolResult: null,
      tokensUsed: null,
    };
  },
);
