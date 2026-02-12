import { and, eq, isNull } from "drizzle-orm";

import { db, workspaces, credentials } from "~/db/client";
import { fetchPRForBranch } from "~/lib/fetchPRForBranch";
import { createLogger } from "~/lib/logger";
import { prMonitorQueue } from "~/lib/queue";

const logger = createLogger("pr-monitor-scheduler");

/**
 * Scheduler that periodically checks for PRs and enqueues monitoring jobs.
 * Automatically detects PRs by branch name - no agent notification needed!
 * Runs every minute.
 */
export function startPrMonitorScheduler() {
  logger.info("Starting PR monitor scheduler");

  // Run immediately on startup
  schedulePrMonitorJobs().catch((err) => {
    logger.error({ error: err.message }, "Failed to schedule PR monitor jobs");
  });

  // Then run every minute
  const interval = setInterval(() => {
    schedulePrMonitorJobs().catch((err) => {
      logger.error(
        { error: err.message },
        "Failed to schedule PR monitor jobs",
      );
    });
  }, 60 * 1000); // 1 minute

  // Return cleanup function
  return () => {
    logger.info("Stopping PR monitor scheduler");
    clearInterval(interval);
  };
}

async function schedulePrMonitorJobs(): Promise<void> {
  try {
    // Find all running, non-archived workspaces on non-main branches
    const runningWorkspaces = await db
      .select({
        id: workspaces.id,
        name: workspaces.name,
        baseBranch: workspaces.baseBranch,
        workingBranch: workspaces.workingBranch,
        prUrl: workspaces.prUrl,
        prNumber: workspaces.prNumber,
        userId: workspaces.userId,
        repoId: workspaces.repoId,
      })
      .from(workspaces)
      .where(
        and(
          eq(workspaces.status, "running"),
          isNull(workspaces.archivedAt), // Explicitly exclude archived workspaces
        ),
      );

    if (runningWorkspaces.length === 0) {
      logger.debug("No running workspaces to check");
      return;
    }

    logger.info(
      { count: runningWorkspaces.length },
      "Checking workspaces for PRs",
    );

    // Check each workspace for a PR
    const workspacesToMonitor: Array<{
      id: string;
      name: string;
      prNumber: number;
    }> = [];

    for (const workspace of runningWorkspaces) {
      // Skip if PR already registered
      if (workspace.prUrl && workspace.prNumber) {
        workspacesToMonitor.push({
          id: workspace.id,
          name: workspace.name,
          prNumber: workspace.prNumber,
        });
        continue;
      }

      // Determine which branch to check for PRs:
      // 1. Use workingBranch if set
      // 2. If baseBranch is main/master, use workspace name (agents create branches with workspace name)
      // 3. Otherwise use baseBranch
      let branch: string;
      if (workspace.workingBranch) {
        branch = workspace.workingBranch;
      } else if (
        workspace.baseBranch === "main" ||
        workspace.baseBranch === "master"
      ) {
        // Agents are instructed to use workspace name as branch name
        branch = workspace.name;
      } else {
        branch = workspace.baseBranch || workspace.name;
      }

      if (!branch) {
        continue;
      }

      // Try to find PR for this branch
      try {
        // Get repo URL - hardcoded for now
        const repoUrl = "https://github.com/runlightyear/lightyear-private";

        // Get GitHub token
        const githubCredential = await db.query.credentials.findFirst({
          where: and(
            eq(credentials.userId, workspace.userId),
            eq(credentials.type, "github_token"),
          ),
        });

        if (!githubCredential) {
          logger.debug(
            { workspaceId: workspace.id, workspaceName: workspace.name },
            "No GitHub token found, skipping PR check",
          );
          continue;
        }

        const githubToken = githubCredential.encryptedValue;

        // Check for PR
        const prInfo = await fetchPRForBranch(repoUrl, branch, githubToken);

        if (prInfo) {
          logger.info(
            {
              workspaceId: workspace.id,
              workspaceName: workspace.name,
              branch,
              prNumber: prInfo.number,
            },
            "Found PR for workspace branch, registering",
          );

          // Register the PR
          await db
            .update(workspaces)
            .set({
              prUrl: prInfo.url,
              prNumber: prInfo.number,
              lastCheckedAt: new Date(),
            })
            .where(eq(workspaces.id, workspace.id));

          workspacesToMonitor.push({
            id: workspace.id,
            name: workspace.name,
            prNumber: prInfo.number,
          });
        }
      } catch (error) {
        logger.error(
          {
            workspaceId: workspace.id,
            workspaceName: workspace.name,
            branch,
            error: error instanceof Error ? error.message : "Unknown error",
          },
          "Error checking for PR",
        );
        // Continue with other workspaces
      }
    }

    if (workspacesToMonitor.length === 0) {
      logger.debug("No workspaces with PRs to monitor");
      return;
    }

    logger.info(
      { count: workspacesToMonitor.length },
      "Scheduling PR monitor jobs for workspaces",
    );

    // Enqueue a job for each workspace with a PR
    const promises = workspacesToMonitor.map((workspace) =>
      prMonitorQueue.add(
        `monitor-${workspace.id}`,
        {
          workspaceId: workspace.id,
          workspaceName: workspace.name,
          prNumber: workspace.prNumber,
        },
        {
          jobId: `pr-monitor-${workspace.id}`, // Use stable job ID to prevent duplicates
          removeOnComplete: true,
          removeOnFail: false,
        },
      ),
    );

    await Promise.all(promises);

    logger.info(
      { count: workspacesToMonitor.length },
      "PR monitor jobs scheduled successfully",
    );
  } catch (error) {
    logger.error(
      {
        error: error instanceof Error ? error.message : "Unknown error",
      },
      "Error scheduling PR monitor jobs",
    );
    throw error;
  }
}
