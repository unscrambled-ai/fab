import { eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { db, workspaces } from "~/db/client";
import { createLogger } from "~/lib/logger";
import { updateWorkspacePR } from "~/lib/updateWorkspacePR";

const logger = createLogger("notify-pr");

export const runtime = "nodejs";

const notifyPrSchema = z.object({
  prUrl: z.string().url(),
});

/**
 * Endpoint for agents to notify when they create a PR.
 * This triggers PR monitoring to begin.
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id: workspaceId } = await context.params;

  try {
    // Parse request body
    const body = await request.json();
    const parsed = notifyPrSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.errors[0]?.message ?? "Invalid input" },
        { status: 400 },
      );
    }

    const { prUrl } = parsed.data;

    // Verify workspace exists and is running
    const workspace = await db.query.workspaces.findFirst({
      where: eq(workspaces.id, workspaceId),
    });

    if (!workspace) {
      return NextResponse.json(
        { error: "Workspace not found" },
        { status: 404 },
      );
    }

    if (workspace.status !== "running") {
      return NextResponse.json(
        { error: "Workspace is not running" },
        { status: 400 },
      );
    }

    // Update workspace with PR information
    await updateWorkspacePR({ workspaceId, prUrl });

    logger.info(
      { workspaceId, prUrl },
      "PR notification received and workspace updated",
    );

    return NextResponse.json({
      success: true,
      message: "PR monitoring started",
    });
  } catch (error) {
    logger.error(
      {
        workspaceId,
        error: error instanceof Error ? error.message : "Unknown error",
      },
      "Failed to process PR notification",
    );

    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
