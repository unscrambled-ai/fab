import { faker } from "@faker-js/faker";
import { Factory } from "fishery";

import { db, repos } from "~/db/client";

type RepoInsert = typeof repos.$inferInsert;
type RepoSelect = typeof repos.$inferSelect;

/**
 * Factory for creating Repo records with Drizzle ORM
 *
 * @example
 * const user = await userFactory.create();
 * const repo = await repoFactory.create({ userId: user.id });
 */
export const repoFactory = Factory.define<RepoInsert, any, RepoSelect>(
  ({ onCreate }) => {
    onCreate(async (repo) => {
      const [created] = await db.insert(repos).values(repo).returning();
      return created;
    });

    return {
      userId: "00000000-0000-0000-0000-000000000000", // Must be provided
      name: faker.helpers.slugify(faker.lorem.words(2)).toLowerCase(),
      githubUrl: `https://github.com/${faker.internet.userName()}/${faker.helpers.slugify(faker.lorem.word())}`,
      defaultBranch: "main",
      dockerfilePath: "./Dockerfile",
      ecrImageUri: null,
      imageBuildStatus: null,
      lastImageBuildAt: null,
    };
  },
);
