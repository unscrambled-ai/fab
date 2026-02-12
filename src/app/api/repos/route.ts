import { and, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { db, repos } from "~/db/client";
import { getAuth } from "~/lib/auth-helpers";
import { createLogger } from "~/lib/logger";

const logger = createLogger("repos");

export const runtime = "nodejs";

const createRepoSchema = z.object({
  name: z
    .string()
    .min(1)
    .max(100)
    .regex(/^[a-z0-9-]+$/, {
      message: "Name must be lowercase alphanumeric with hyphens only",
    }),
  githubUrl: z.string().url().startsWith("https://github.com/"),
  defaultBranch: z.string().default("main"),
  dockerfilePath: z.string().default("./Dockerfile"),
});

// List repos
export async function GET() {
  const authResult = await getAuth();
  if (!authResult.success) return authResult.error;
  const { user } = authResult.auth;

  const repoList = await db
    .select()
    .from(repos)
    .where(eq(repos.userId, user.id))
    .orderBy(repos.name);

  return NextResponse.json({ repos: repoList });
}

// Create repo
export async function POST(request: NextRequest) {
  const authResult = await getAuth();
  if (!authResult.success) return authResult.error;
  const { user } = authResult.auth;

  const body = await request.json();
  const parsed = createRepoSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.errors[0]?.message ?? "Invalid input" },
      { status: 400 },
    );
  }

  const data = parsed.data;

  // Check if repo with same name exists for this user
  const existing = await db
    .select()
    .from(repos)
    .where(and(eq(repos.userId, user.id), eq(repos.name, data.name)))
    .limit(1);

  if (existing.length > 0) {
    return NextResponse.json(
      { error: "Repo with this name already exists" },
      { status: 400 },
    );
  }

  const [repo] = await db
    .insert(repos)
    .values({
      ...data,
      userId: user.id,
    })
    .returning();

  logger.info(
    { userId: user.id, repoId: repo.id, name: repo.name },
    "Repo created",
  );

  return NextResponse.json({ repo }, { status: 201 });
}
