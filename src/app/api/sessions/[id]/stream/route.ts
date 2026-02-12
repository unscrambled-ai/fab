import { and, desc, eq } from "drizzle-orm";
import { NextRequest } from "next/server";

import { db, sessions, messages } from "~/db/client";
import { getAuth } from "~/lib/auth-helpers";
import { createLogger } from "~/lib/logger";

const logger = createLogger("sessions");

export const runtime = "nodejs";

// Stream session messages (SSE)
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const authResult = await getAuth();
  if (!authResult.success) return authResult.error;
  const { user } = authResult.auth;

  const { id: sessionId } = await params;

  // Verify session exists and belongs to user
  const results = await db
    .select()
    .from(sessions)
    .where(and(eq(sessions.id, sessionId), eq(sessions.userId, user.id)))
    .limit(1);

  const session = results[0];

  if (!session) {
    return new Response(JSON.stringify({ error: "Session not found" }), {
      status: 404,
      headers: { "Content-Type": "application/json" },
    });
  }

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const startedAtMs = Date.now();
      const maxStreamMs = 10 * 60 * 1000;
      const seenMessageIds = new Set<string>();
      let isComplete = false;

      const sendSSE = (event: string, data: unknown, id?: string) => {
        let message = `event: ${event}\ndata: ${JSON.stringify(data)}\n`;
        if (id) message += `id: ${id}\n`;
        message += "\n";
        controller.enqueue(encoder.encode(message));
      };

      // Poll for new messages (TODO: replace with Redis pub/sub)
      while (!isComplete && Date.now() - startedAtMs < maxStreamMs) {
        try {
          // Get session status
          const sessionResults = await db
            .select()
            .from(sessions)
            .where(eq(sessions.id, sessionId))
            .limit(1);

          const currentSession = sessionResults[0];

          if (!currentSession) {
            sendSSE("error", { error: "Session not found" });
            break;
          }

          // Send status update
          sendSSE("status", { status: currentSession.status });

          // Check if complete
          if (
            ["completed", "failed", "cancelled"].includes(currentSession.status)
          ) {
            isComplete = true;
          }

          // Fetch the most recent messages to avoid unbounded growth
          const latestMessages = await db
            .select()
            .from(messages)
            .where(eq(messages.sessionId, sessionId))
            .orderBy(desc(messages.createdAt))
            .limit(100);

          // Send in chronological order
          for (const message of latestMessages.reverse()) {
            if (seenMessageIds.has(message.id)) continue;

            sendSSE("message", message, message.id);
            seenMessageIds.add(message.id);
          }

          // Keep memory bounded
          if (seenMessageIds.size > 500) {
            seenMessageIds.clear();
          }

          if (!isComplete) {
            await new Promise((resolve) => setTimeout(resolve, 2000));
          }
        } catch (err) {
          logger.error({ err, sessionId }, "SSE stream error");
          sendSSE("error", { error: "Stream error" });
          break;
        }
      }

      const reason = isComplete ? "completed" : "timeout";
      sendSSE("done", { sessionId, reason });
      controller.close();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
}
