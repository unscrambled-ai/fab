import { and, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { db, repos } from "~/db/client";
import { getAuth } from "~/lib/auth-helpers";
import { createLogger } from "~/lib/logger";

const logger = createLogger("repos");

export const runtime = "nodejs";

const updateRepoSchema = z.object({
  defaultBranch: z.string().optional(),
  dockerfilePath: z.string().optional(),
});

// Get single repo
export async function GET(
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

  return NextResponse.json({ repo });
}

// Update repo
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const authResult = await getAuth();
  if (!authResult.success) return authResult.error;
  const { user } = authResult.auth;

  const { id: repoId } = await params;
  const body = await request.json();
  const parsed = updateRepoSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.errors[0]?.message ?? "Invalid input" },
      { status: 400 },
    );
  }

  const data = parsed.data;

  const result = await db
    .update(repos)
    .set({
      ...data,
      updatedAt: new Date(),
    })
    .where(and(eq(repos.id, repoId), eq(repos.userId, user.id)))
    .returning();

  if (result.length === 0) {
    return NextResponse.json({ error: "Repo not found" }, { status: 404 });
  }

  logger.info({ userId: user.id, repoId }, "Repo updated");

  return NextResponse.json({ repo: result[0] });
}

// Delete repo
export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const authResult = await getAuth();
  if (!authResult.success) return authResult.error;
  const { user } = authResult.auth;

  const { id: repoId } = await params;

  const result = await db
    .delete(repos)
    .where(and(eq(repos.id, repoId), eq(repos.userId, user.id)))
    .returning();

  if (result.length === 0) {
    return NextResponse.json({ error: "Repo not found" }, { status: 404 });
  }

  logger.info({ userId: user.id, repoId }, "Repo deleted");

  return NextResponse.json({ success: true });
}
