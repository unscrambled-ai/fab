import { and, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";

import { db, repos } from "~/db/client";
import { getAuth } from "~/lib/auth-helpers";
import { createLogger } from "~/lib/logger";


const logger = createLogger("repos");

export const runtime = "nodejs";

// Trigger image build
export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const authResult = await getAuth();
  if (!authResult.success) return authResult.error;
  const { user } = authResult.auth;

  const { id: repoId } = await params;

  const results = await db
    .select()
    .from(repos)
    .where(and(eq(repos.id, repoId), eq(repos.userId, user.id)))
    .limit(1);

  const repo = results[0];

  if (!repo) {
    return NextResponse.json({ error: "Repo not found" }, { status: 404 });
  }

  // TODO: Queue image build job
  logger.info(
    { userId: user.id, repoId, repoName: repo.name },
    "Image build triggered",
  );

  await db
    .update(repos)
    .set({
      imageBuildStatus: "building",
      updatedAt: new Date(),
    })
    .where(and(eq(repos.id, repoId), eq(repos.userId, user.id)));

  return NextResponse.json({
    message: "Build triggered",
    repo: {
      ...repo,
      imageBuildStatus: "building",
    },
  });
}
