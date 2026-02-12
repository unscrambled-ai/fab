import { exec } from "child_process";
import { promisify } from "util";

import { and, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";

import { db, workspaces } from "~/db/client";
import { validateApiKey } from "~/lib/apiKey";
import { getAuth } from "~/lib/auth-helpers";
import { createLogger } from "~/lib/logger";

const execAsync = promisify(exec);

const logger = createLogger("workspaces:server-logs");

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
    maxBuffer: 10 * 1024 * 1024, // 10MB buffer
    timeout: options.timeout ?? 10000,
  });
  return stdout;
}

// Get server logs from workspace container
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { user, error } = await getUser(request);
  if (!user) return error;

  const { id: workspaceId } = await params;
  const { searchParams } = new URL(request.url);
  const serverName = searchParams.get("server");
  const lines = parseInt(searchParams.get("lines") || "200", 10);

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

  // If a specific server is requested, return just that server's logs
  if (serverName) {
    const server = servers.find((s) => s.name === serverName);
    if (!server) {
      return NextResponse.json(
        { error: `Server '${serverName}' not found` },
        { status: 404 },
      );
    }

    try {
      const logOutput = await runCommand(
        `docker exec ${containerName} tail -n ${lines} /tmp/${server.name}.log 2>/dev/null || echo "[No logs available yet]"`,
      );
      return NextResponse.json({
        server: server.name,
        logs: logOutput,
      });
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : "Unknown error";
      logger.error(
        { workspaceId, serverName, error: errorMessage },
        "Failed to fetch server logs",
      );
      return NextResponse.json({
        server: server.name,
        logs: `[Error fetching logs: ${errorMessage}]`,
      });
    }
  }

  // Return logs for all servers
  const results: { name: string; logs: string }[] = [];

  for (const server of servers) {
    try {
      const logOutput = await runCommand(
        `docker exec ${containerName} tail -n ${lines} /tmp/${server.name}.log 2>/dev/null || echo "[No logs available yet]"`,
      );
      results.push({ name: server.name, logs: logOutput });
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : "Unknown error";
      results.push({
        name: server.name,
        logs: `[Error fetching logs: ${errorMessage}]`,
      });
    }
  }

  logger.info({ userId: user.id, workspaceId }, "Fetched server logs");

  return NextResponse.json({ servers: results });
}
