import { exec } from "child_process";
import { promisify } from "util";

import { and, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";

import { db, workspaces } from "~/db/client";
import { validateApiKey } from "~/lib/apiKey";
import { getAuth } from "~/lib/auth-helpers";
import { createLogger } from "~/lib/logger";

const execAsync = promisify(exec);

const logger = createLogger("workspaces:restart-opencode");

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

async function runCommand(
  cmd: string,
  options: { timeout?: number } = {},
): Promise<string> {
  const { stdout } = await execAsync(cmd, {
    maxBuffer: 10 * 1024 * 1024,
    timeout: options.timeout ?? 30000,
  });
  return stdout;
}

// Restart OpenCode server in workspace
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

  if (workspace.status !== "running") {
    return NextResponse.json(
      { error: "Workspace is not running" },
      { status: 400 },
    );
  }

  if (!workspace.opencodePort) {
    return NextResponse.json(
      { error: "OpenCode is not configured for this workspace" },
      { status: 400 },
    );
  }

  const containerName = `fab-${workspace.id}`;
  const opencodeInternalPort = 4096; // Standard internal port from config

  // Check if container is running
  try {
    await runCommand(`docker inspect ${containerName}`);
  } catch {
    return NextResponse.json(
      { error: "Container is not running" },
      { status: 400 },
    );
  }

  try {
    logger.info({ workspaceId }, "Restarting OpenCode server");

    // Kill any existing OpenCode process
    await runCommand(
      `docker exec ${containerName} pkill -9 -f 'opencode serve' || true`,
      { timeout: 10000 },
    );

    // Wait for process to fully terminate
    await new Promise((resolve) => setTimeout(resolve, 1000));

    // Start OpenCode server fresh
    await runCommand(
      `docker exec -d -w /workspace ${containerName} bash -c "opencode serve --hostname 0.0.0.0 --port ${opencodeInternalPort}"`,
    );

    // Wait for OpenCode server to be ready (with timeout)
    let serverReady = false;
    for (let i = 0; i < 15; i++) {
      try {
        await runCommand(
          `docker exec ${containerName} curl -s http://localhost:${opencodeInternalPort}/health`,
          { timeout: 5000 },
        );
        serverReady = true;
        break;
      } catch {
        // Server not ready yet, wait and retry
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
    }

    if (!serverReady) {
      logger.error({ workspaceId }, "OpenCode server failed to become ready");
      return NextResponse.json(
        { success: false, error: "OpenCode server failed to start" },
        { status: 500 },
      );
    }

    logger.info({ workspaceId }, "OpenCode server restarted successfully");

    return NextResponse.json({
      success: true,
      message: "OpenCode server restarted successfully",
    });
  } catch (err: unknown) {
    const errorMessage = err instanceof Error ? err.message : "Unknown error";
    logger.error(
      { workspaceId, error: errorMessage },
      "Failed to restart OpenCode server",
    );
    return NextResponse.json(
      { success: false, error: errorMessage },
      { status: 500 },
    );
  }
}
