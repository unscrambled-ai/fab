import { exec } from "child_process";
import { promisify } from "util";

import { and, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";

import { db, workspaces } from "~/db/client";
import { validateApiKey } from "~/lib/apiKey";
import { getAuth } from "~/lib/auth-helpers";
import { createLogger } from "~/lib/logger";

const execAsync = promisify(exec);

const logger = createLogger("workspaces:restart-servers");

export const runtime = "nodejs";

interface WorkspaceServer {
  name: string;
  description?: string;
  command?: string;
  internalPort: number;
  externalPort: number;
  url: string;
}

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

// Restart servers in workspace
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

  if (!workspace.servers) {
    return NextResponse.json(
      { error: "No servers configured for this workspace" },
      { status: 400 },
    );
  }

  const containerName = `fab-${workspace.id}`;
  const servers = JSON.parse(workspace.servers) as WorkspaceServer[];

  // Check if container is running
  try {
    await runCommand(`docker inspect ${containerName}`);
  } catch {
    return NextResponse.json(
      { error: "Container is not running" },
      { status: 400 },
    );
  }

  const results: { name: string; success: boolean; error?: string }[] = [];

  for (const server of servers) {
    if (!server.command) {
      results.push({
        name: server.name,
        success: false,
        error: "No command configured",
      });
      continue;
    }

    try {
      // Diagnostic: Check what's using the port before we try to kill
      try {
        const portCheck = await runCommand(
          `docker exec ${containerName} bash -c "ss -tlnp 'sport = :${server.internalPort}' 2>/dev/null || echo 'ss not available'"`,
          { timeout: 5000 },
        );
        if (portCheck.trim() && !portCheck.includes("ss not available")) {
          logger.info(
            {
              workspaceId,
              serverName: server.name,
              port: server.internalPort,
              status: portCheck.trim(),
            },
            "Port status before kill",
          );
        }
      } catch {
        // Ignore diagnostic errors
      }

      // Kill any existing process using the server's port
      // Note: fuser may not be installed, so we use ss + kill as a fallback
      await runCommand(
        `docker exec ${containerName} bash -c "fuser -k ${server.internalPort}/tcp 2>/dev/null || ss -tlnp 'sport = :${server.internalPort}' | grep -oP 'pid=\\K[0-9]+' | xargs -r kill -9 2>/dev/null || true"`,
        { timeout: 10000 },
      );

      // Small delay to let the process fully terminate
      await new Promise((resolve) => setTimeout(resolve, 500));

      // Diagnostic: Verify port is now free
      try {
        const portCheckAfter = await runCommand(
          `docker exec ${containerName} bash -c "ss -tlnp 'sport = :${server.internalPort}' 2>/dev/null | grep -v '^State' || echo 'port is free'"`,
          { timeout: 5000 },
        );
        const portStatus = portCheckAfter.trim();
        if (portStatus && portStatus !== "port is free") {
          logger.warn(
            {
              workspaceId,
              serverName: server.name,
              port: server.internalPort,
              status: portStatus,
            },
            "Port still in use after kill",
          );
        }
      } catch {
        // Ignore diagnostic errors
      }

      // Start the server fresh
      const escapedCommand = server.command.replace(/"/g, '\\"');
      await runCommand(
        `docker exec -d -w /workspace ${containerName} bash -lc 'nohup bash -c "${escapedCommand}" > /tmp/${server.name}.log 2>&1'`,
      );

      logger.info(
        { workspaceId, serverName: server.name },
        "Server restarted successfully",
      );
      results.push({ name: server.name, success: true });
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : "Unknown error";
      logger.error(
        { workspaceId, serverName: server.name, error: errorMessage },
        "Failed to restart server",
      );
      results.push({ name: server.name, success: false, error: errorMessage });
    }
  }

  const allSucceeded = results.every((r) => r.success);
  const anySucceeded = results.some((r) => r.success);

  logger.info(
    { userId: user.id, workspaceId, results },
    "Server restart completed",
  );

  return NextResponse.json({
    success: allSucceeded,
    partialSuccess: !allSucceeded && anySucceeded,
    results,
  });
}
