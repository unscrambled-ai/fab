import { eq } from "drizzle-orm";

import { createLogger } from "./logger";

import { db, workspaces } from "~/db/client";

const logger = createLogger("update-workspace-pr");

export interface UpdateWorkspacePROptions {
  workspaceId: string;
  prUrl: string;
}

/**
 * Update workspace with PR information after agent creates a PR.
 * Extracts PR number from URL and stores it for monitoring.
 */
export async function updateWorkspacePR({
  workspaceId,
  prUrl,
}: UpdateWorkspacePROptions): Promise<void> {
  try {
    // Extract PR number from URL
    // Example: https://github.com/owner/repo/pull/123
    const prMatch = prUrl.match(/\/pull\/(\d+)$/);
    const prNumber = prMatch ? parseInt(prMatch[1]) : null;

    logger.info(
      { workspaceId, prUrl, prNumber },
      "Updating workspace with PR information",
    );

    await db
      .update(workspaces)
      .set({
        prUrl,
        prNumber,
        lastCheckedAt: new Date(), // Initialize check time
      })
      .where(eq(workspaces.id, workspaceId));

    logger.info({ workspaceId, prNumber }, "Workspace PR updated successfully");
  } catch (error) {
    logger.error(
      {
        workspaceId,
        prUrl,
        error: error instanceof Error ? error.message : "Unknown error",
      },
      "Failed to update workspace PR",
    );
    throw error;
  }
}
