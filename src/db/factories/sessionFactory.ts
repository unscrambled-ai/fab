import { faker } from "@faker-js/faker";
import { Factory } from "fishery";

import { db, sessions } from "~/db/client";

type SessionInsert = typeof sessions.$inferInsert;
type SessionSelect = typeof sessions.$inferSelect;

/**
 * Factory for creating Session (agent session) records with Drizzle ORM
 *
 * @example
 * const user = await userFactory.create();
 * const repo = await repoFactory.create({ userId: user.id });
 * const session = await sessionFactory.create({ userId: user.id, repoId: repo.id });
 */
export const sessionFactory = Factory.define<SessionInsert, any, SessionSelect>(
  ({ onCreate }) => {
    onCreate(async (session) => {
      const [created] = await db.insert(sessions).values(session).returning();
      return created;
    });

    return {
      userId: "00000000-0000-0000-0000-000000000000", // Must be provided
      repoId: "00000000-0000-0000-0000-000000000000", // Must be provided
      status: "pending",
      prompt: faker.lorem.paragraph(),
      baseBranch: "main",
      workingBranch: null,
      prUrl: null,
      prNumber: null,
      ecsTaskArn: null,
      startedAt: null,
      completedAt: null,
      errorMessage: null,
    };
  },
);
