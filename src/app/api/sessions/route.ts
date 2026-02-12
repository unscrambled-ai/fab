import { and, desc, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { db, sessions, repos, messages } from "~/db/client";
import { getAuth } from "~/lib/auth-helpers";
import { createLogger } from "~/lib/logger";

const logger = createLogger("sessions");

export const runtime = "nodejs";

const createSessionSchema = z.object({
  repoId: z.string().uuid(),
  prompt: z.string().min(1).max(10000),
  baseBranch: z.string().default("main"),
});

const listSessionsSchema = z.object({
  status: z
    .enum([
      "pending",
      "starting",
      "running",
      "completed",
      "failed",
      "cancelled",
    ])
    .optional(),
  repoId: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});

// List sessions
export async function GET(request: NextRequest) {
  const authResult = await getAuth();
  if (!authResult.success) return authResult.error;
  const { user } = authResult.auth;

  const searchParams = request.nextUrl.searchParams;
  const queryParams = {
    status: searchParams.get("status") ?? undefined,
    repoId: searchParams.get("repoId") ?? undefined,
    limit: searchParams.get("limit") ?? 20,
    offset: searchParams.get("offset") ?? 0,
  };

  const parsed = listSessionsSchema.safeParse(queryParams);

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.errors[0]?.message ?? "Invalid input" },
      { status: 400 },
    );
  }

  const { status, repoId, limit, offset } = parsed.data;

  const conditions = [eq(sessions.userId, user.id)];
  if (status) {
    conditions.push(eq(sessions.status, status));
  }
  if (repoId) {
    conditions.push(eq(sessions.repoId, repoId));
  }

  const results = await db
    .select({
      session: sessions,
      repo: repos,
    })
    .from(sessions)
    .innerJoin(repos, eq(sessions.repoId, repos.id))
    .where(and(...conditions))
    .orderBy(desc(sessions.createdAt))
    .limit(limit)
    .offset(offset);

  return NextResponse.json({
    sessions: results.map((r) => ({
      ...r.session,
      repo: {
        id: r.repo.id,
        name: r.repo.name,
      },
    })),
  });
}

// Create session
export async function POST(request: NextRequest) {
  const authResult = await getAuth();
  if (!authResult.success) return authResult.error;
  const { user } = authResult.auth;

  const body = await request.json();
  const parsed = createSessionSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.errors[0]?.message ?? "Invalid input" },
      { status: 400 },
    );
  }

  const { repoId, prompt, baseBranch } = parsed.data;

  // Verify repo exists and belongs to user
  const repoResults = await db
    .select()
    .from(repos)
    .where(and(eq(repos.id, repoId), eq(repos.userId, user.id)))
    .limit(1);

  const repo = repoResults[0];

  if (!repo) {
    return NextResponse.json({ error: "Repo not found" }, { status: 404 });
  }

  // Create session
  const [session] = await db
    .insert(sessions)
    .values({
      userId: user.id,
      repoId,
      prompt,
      baseBranch,
      status: "pending",
    })
    .returning();

  // Create initial user message
  await db.insert(messages).values({
    sessionId: session.id,
    role: "user",
    content: prompt,
  });

  logger.info(
    { userId: user.id, sessionId: session.id, repoId, repoName: repo.name },
    "Session created",
  );

  // TODO: Queue session start job

  return NextResponse.json(
    {
      session: {
        ...session,
        repo: {
          id: repo.id,
          name: repo.name,
        },
      },
    },
    { status: 201 },
  );
}
