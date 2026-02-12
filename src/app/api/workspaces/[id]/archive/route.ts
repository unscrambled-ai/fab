import { exec } from "child_process";
import { promisify } from "util";

import { and, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";

import { db, workspaces } from "~/db/client";
import { validateApiKey } from "~/lib/apiKey";
import { getAuth } from "~/lib/auth-helpers";
import { createLogger } from "~/lib/logger";

const execAsync = promisify(exec);

const logger = createLogger("workspaces");

export const runtime = "nodejs";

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

// Archive workspace
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { user, error } = await getUser(request);
  if (!user) return error;

  const { id: workspaceId } = await params;

  // Check if workspace exists and belongs to user
  const existing = await db
    .select()
    .from(workspaces)
    .where(and(eq(workspaces.id, workspaceId), eq(workspaces.userId, user.id)))
    .limit(1);

  if (existing.length === 0) {
    return NextResponse.json({ error: "Workspace not found" }, { status: 404 });
  }

  const workspace = existing[0];

  if (workspace.archivedAt) {
    return NextResponse.json(
      { error: "Workspace is already archived" },
      { status: 400 },
    );
  }

  // Archive the workspace
  const result = await db
    .update(workspaces)
    .set({
      archivedAt: new Date(),
      status: "stopped",
      updatedAt: new Date(),
    })
    .where(and(eq(workspaces.id, workspaceId), eq(workspaces.userId, user.id)))
    .returning();

  // Stop and remove the Docker container (fire and forget)
  const containerName = `fab-${workspace.id}`;
  execAsync(`docker stop ${containerName} 2>/dev/null || true`)
    .then(() => execAsync(`docker rm ${containerName} 2>/dev/null || true`))
    .then(() =>
      logger.info({ workspaceId, containerName }, "Container removed"),
    )
    .catch(() => {}); // Ignore errors - container might not exist

  logger.info({ userId: user.id, workspaceId }, "Workspace archived");

  return NextResponse.json({ workspace: result[0] });
}
