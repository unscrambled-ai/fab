import { and, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { db, workspaces, repos, WORKSPACE_STATUSES } from "~/db/client";
import { validateApiKey } from "~/lib/apiKey";
import { getAuth } from "~/lib/auth-helpers";
import { createLogger } from "~/lib/logger";

const logger = createLogger("workspaces");

export const runtime = "nodejs";

// Helper to get user - supports session auth and API key
async function getUser(request: NextRequest) {
  // Try session auth first
  const authResult = await getAuth();
  if (authResult.success) {
    return { user: authResult.auth.user, error: null };
  }

  // Try API key from Authorization header
  const authHeader = request.headers.get("Authorization");
  if (authHeader?.startsWith("Bearer ")) {
    const apiKey = authHeader.slice(7);
    const user = await validateApiKey(apiKey);
    if (user) {
      return { user, error: null };
    }
    return {
      user: null,
      error: NextResponse.json({ error: "Invalid API key" }, { status: 401 }),
    };
  }

  return { user: null, error: authResult.error };
}

const updateWorkspaceSchema = z.object({
  name: z
    .string()
    .min(1)
    .max(100)
    .regex(/^[a-z0-9-]+$/, {
      message: "Name must be lowercase alphanumeric with hyphens only",
    })
    .optional(),
  baseBranch: z.string().optional(),
  status: z.enum(WORKSPACE_STATUSES).optional(),
  vmLogs: z.string().optional(),
  errorMessage: z.string().optional(),
});

// Get single workspace
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const authResult = await getAuth();
  if (!authResult.success) return authResult.error;
  const { user } = authResult.auth;

  const { id: workspaceId } = await params;

  const results = await db
    .select({
      workspace: workspaces,
      repo: repos,
    })
    .from(workspaces)
    .leftJoin(repos, eq(workspaces.repoId, repos.id))
    .where(and(eq(workspaces.id, workspaceId), eq(workspaces.userId, user.id)))
    .limit(1);

  const result = results[0];

  if (!result) {
    return NextResponse.json({ error: "Workspace not found" }, { status: 404 });
  }

  return NextResponse.json({
    workspace: {
      ...result.workspace,
      repo: result.repo,
    },
  });
}

// Update workspace
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { user, error } = await getUser(request);
  if (!user) return error;

  const { id: workspaceId } = await params;
  const body = await request.json();
  const parsed = updateWorkspaceSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.errors[0]?.message ?? "Invalid input" },
      { status: 400 },
    );
  }

  const data = parsed.data;

  // If renaming, check for conflicts
  if (data.name) {
    const existing = await db
      .select()
      .from(workspaces)
      .where(
        and(eq(workspaces.userId, user.id), eq(workspaces.name, data.name)),
      )
      .limit(1);

    if (existing.length > 0 && existing[0].id !== workspaceId) {
      return NextResponse.json(
        { error: "Workspace with this name already exists" },
        { status: 400 },
      );
    }
  }

  const result = await db
    .update(workspaces)
    .set({
      ...data,
      updatedAt: new Date(),
    })
    .where(and(eq(workspaces.id, workspaceId), eq(workspaces.userId, user.id)))
    .returning();

  if (result.length === 0) {
    return NextResponse.json({ error: "Workspace not found" }, { status: 404 });
  }

  logger.info({ userId: user.id, workspaceId }, "Workspace updated");

  return NextResponse.json({ workspace: result[0] });
}

// Delete workspace
export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const authResult = await getAuth();
  if (!authResult.success) return authResult.error;
  const { user } = authResult.auth;

  const { id: workspaceId } = await params;

  const result = await db
    .delete(workspaces)
    .where(and(eq(workspaces.id, workspaceId), eq(workspaces.userId, user.id)))
    .returning();

  if (result.length === 0) {
    return NextResponse.json({ error: "Workspace not found" }, { status: 404 });
  }

  logger.info({ userId: user.id, workspaceId }, "Workspace deleted");

  return NextResponse.json({ success: true });
}
