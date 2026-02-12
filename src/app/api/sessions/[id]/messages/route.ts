import { and, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { db, sessions, messages } from "~/db/client";
import { getAuth } from "~/lib/auth-helpers";
import { createLogger } from "~/lib/logger";

const logger = createLogger("sessions");

export const runtime = "nodejs";

const sendMessageSchema = z.object({
  content: z.string().min(1),
});

// Send follow-up message
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const authResult = await getAuth();
  if (!authResult.success) return authResult.error;
  const { user } = authResult.auth;

  const { id: sessionId } = await params;
  const body = await request.json();
  const parsed = sendMessageSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.errors[0]?.message ?? "Invalid input" },
      { status: 400 },
    );
  }

  const { content } = parsed.data;

  // Verify session exists and belongs to user
  const results = await db
    .select()
    .from(sessions)
    .where(and(eq(sessions.id, sessionId), eq(sessions.userId, user.id)))
    .limit(1);

  const session = results[0];

  if (!session) {
    return NextResponse.json({ error: "Session not found" }, { status: 404 });
  }

  // Only allow messages to running sessions
  if (session.status !== "running") {
    return NextResponse.json(
      { error: "Can only send messages to running sessions" },
      { status: 400 },
    );
  }

  // Create message
  const [message] = await db
    .insert(messages)
    .values({
      sessionId,
      role: "user",
      content,
    })
    .returning();

  logger.info(
    { userId: user.id, sessionId, messageId: message.id },
    "Follow-up message sent",
  );

  // TODO: Notify sandbox via Redis pub/sub

  return NextResponse.json({ message }, { status: 201 });
}
