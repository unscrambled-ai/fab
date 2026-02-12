import { and, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";

import { db, sessions, repos, messages } from "~/db/client";
import { getAuth } from "~/lib/auth-helpers";
import { createLogger } from "~/lib/logger";

const logger = createLogger("sessions");

export const runtime = "nodejs";

// Get single session
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const authResult = await getAuth();
  if (!authResult.success) return authResult.error;
  const { user } = authResult.auth;

  const { id: sessionId } = await params;

  const results = await db
    .select({
      session: sessions,
      repo: repos,
    })
    .from(sessions)
    .innerJoin(repos, eq(sessions.repoId, repos.id))
    .where(and(eq(sessions.id, sessionId), eq(sessions.userId, user.id)))
    .limit(1);

  const result = results[0];

  if (!result) {
    return NextResponse.json({ error: "Session not found" }, { status: 404 });
  }

  // Get messages
  const messageList = await db
    .select()
    .from(messages)
    .where(eq(messages.sessionId, sessionId))
    .orderBy(messages.createdAt);

  return NextResponse.json({
    session: {
      ...result.session,
      repo: {
        id: result.repo.id,
        name: result.repo.name,
        githubUrl: result.repo.githubUrl,
      },
      messages: messageList,
    },
  });
}

// Cancel session
export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const authResult = await getAuth();
  if (!authResult.success) return authResult.error;
  const { user } = authResult.auth;

  const { id: sessionId } = await params;

  const results = await db
    .select()
    .from(sessions)
    .where(and(eq(sessions.id, sessionId), eq(sessions.userId, user.id)))
    .limit(1);

  const session = results[0];

  if (!session) {
    return NextResponse.json({ error: "Session not found" }, { status: 404 });
  }

  // Only allow cancelling pending, starting, or running sessions
  if (!["pending", "starting", "running"].includes(session.status)) {
    return NextResponse.json(
      { error: "Session cannot be cancelled" },
      { status: 400 },
    );
  }

  await db
    .update(sessions)
    .set({
      status: "cancelled",
      completedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(sessions.id, sessionId));

  // TODO: Stop ECS task if running

  logger.info({ userId: user.id, sessionId }, "Session cancelled");

  return NextResponse.json({ success: true });
}
