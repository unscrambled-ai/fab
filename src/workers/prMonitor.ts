import { execSync } from "child_process";

import { Worker, Job } from "bullmq";
import { eq, and } from "drizzle-orm";

import { db, workspaces, credentials } from "~/db/client";
import { createLogger } from "~/lib/logger";
import { connection } from "~/lib/queue";
import { sendToAgent } from "~/lib/sendToAgent";

const logger = createLogger("pr-monitor-worker");

export interface PrMonitorJobData {
  workspaceId: string;
  workspaceName?: string; // Optional for better logging
  prNumber?: number; // Optional for better logging
}

interface CICheck {
  id: number; // Check run ID for deduplication
  name: string;
  status: string; // 'queued', 'in_progress', 'completed'
  conclusion: string | null; // 'success', 'failure', 'cancelled', 'timed_out', etc.
  detailsUrl: string | null;
}

interface PRComment {
  id: number;
  user: string;
  body: string;
  createdAt: string;
}

/**
 * Check CI status and PR comments for a workspace's PR.
 * Sends feedback to the agent if there are failures or bot comments.
 */
async function processPrMonitor(job: Job<PrMonitorJobData>): Promise<void> {
  const { workspaceId } = job.data;

  // Get workspace details
  const workspace = await db.query.workspaces.findFirst({
    where: eq(workspaces.id, workspaceId),
  });

  if (!workspace) {
    logger.warn({ workspaceId }, "Workspace not found");
    return;
  }

  logger.info(
    {
      workspaceId,
      workspaceName: workspace.name,
      prNumber: workspace.prNumber,
    },
    "Processing PR monitor job",
  );

  // Skip if workspace is not running, archived, or has no PR
  if (
    workspace.status !== "running" ||
    workspace.archivedAt || // Skip archived workspaces
    !workspace.prUrl ||
    !workspace.prNumber
  ) {
    logger.debug(
      {
        workspaceId,
        status: workspace.status,
        archived: !!workspace.archivedAt,
        hasPr: !!workspace.prUrl,
      },
      "Skipping workspace - not running, archived, or no PR",
    );
    return;
  }

  // Skip if no active OpenCode session
  if (!workspace.activeSessionId || !workspace.opencodeServerUrl) {
    logger.info(
      {
        workspaceId,
        workspaceName: workspace.name,
        hasSessionId: !!workspace.activeSessionId,
        hasOpencodeUrl: !!workspace.opencodeServerUrl,
      },
      "Skipping workspace - no active OpenCode session",
    );
    return;
  }

  // Get GitHub token
  const githubCredential = await db.query.credentials.findFirst({
    where: and(
      eq(credentials.userId, workspace.userId),
      eq(credentials.type, "github_token"),
    ),
  });

  if (!githubCredential) {
    logger.warn({ workspaceId }, "No GitHub token found for user");
    return;
  }

  const githubToken = githubCredential.encryptedValue;

  // Extract owner/repo/pr from PR URL
  // Example: https://github.com/owner/repo/pull/123
  const prMatch = workspace.prUrl.match(
    /github\.com\/([^/]+)\/([^/]+)\/pull\/(\d+)/,
  );
  if (!prMatch) {
    logger.warn(
      { workspaceId, prUrl: workspace.prUrl },
      "Invalid PR URL format",
    );
    return;
  }

  const [, owner, repo, prNumberStr] = prMatch;
  const prNumber = parseInt(prNumberStr);

  try {
    // First, check if PR is still open
    const prStatus = await fetchPRStatus(owner, repo, prNumber, githubToken);

    if (!prStatus) {
      // PR not found - could be deleted OR branch not pushed yet
      // Only archive if the PR was previously checked (has lastCheckedAt)
      // This prevents archiving workspaces where the agent hasn't pushed yet
      if (workspace.lastCheckedAt) {
        logger.warn(
          { workspaceId, workspaceName: workspace.name, prNumber },
          "PR not found after previous checks - likely deleted",
        );

        // Archive workspace and stop container
        await db
          .update(workspaces)
          .set({
            archivedAt: new Date(),
            status: "stopped",
            stoppedAt: new Date(),
          })
          .where(eq(workspaces.id, workspaceId));

        // Stop and remove the Docker container (fire and forget)
        const containerName = `fab-${workspaceId}`;
        try {
          execSync(`docker stop ${containerName} 2>/dev/null || true`, {
            encoding: "utf-8",
            timeout: 30000,
          });
          execSync(`docker rm ${containerName} 2>/dev/null || true`, {
            encoding: "utf-8",
            timeout: 10000,
          });
          logger.info(
            {
              workspaceId,
              workspaceName: workspace.name,
              prNumber,
              containerName,
            },
            "Workspace archived and container removed - PR deleted",
          );
        } catch (error) {
          logger.warn(
            {
              workspaceId,
              workspaceName: workspace.name,
              error: error instanceof Error ? error.message : "Unknown error",
            },
            "Failed to remove container, but workspace archived",
          );
        }
      } else {
        logger.debug(
          { workspaceId, workspaceName: workspace.name, prNumber },
          "PR not found but never checked before - branch likely not pushed yet, skipping",
        );
      }
      return;
    }

    if (prStatus.state === "closed") {
      logger.info(
        {
          workspaceId,
          workspaceName: workspace.name,
          prNumber,
          merged: prStatus.merged,
        },
        prStatus.merged
          ? "PR merged - archiving workspace"
          : "PR closed - archiving workspace",
      );

      // Archive workspace and stop container
      await db
        .update(workspaces)
        .set({
          archivedAt: new Date(),
          status: "stopped",
          stoppedAt: new Date(),
        })
        .where(eq(workspaces.id, workspaceId));

      // Stop and remove the Docker container (fire and forget)
      const containerName = `fab-${workspaceId}`;
      execSync(`docker stop ${containerName} 2>/dev/null || true`, {
        encoding: "utf-8",
        timeout: 30000, // 30 second timeout
      });
      execSync(`docker rm ${containerName} 2>/dev/null || true`, {
        encoding: "utf-8",
        timeout: 10000, // 10 second timeout
      });

      logger.info(
        { workspaceId, workspaceName: workspace.name, prNumber, containerName },
        `Workspace archived and container removed - PR ${prStatus.merged ? "merged" : "closed"}`,
      );
      return;
    }

    // PR is still open, continue with normal monitoring
    // Fetch CI status using gh CLI
    const { checks: ciChecks, headSha } = await fetchCIStatus(
      owner,
      repo,
      prNumber,
      githubToken,
    );
    logger.info(
      {
        workspaceId,
        workspaceName: workspace.name,
        prNumber,
        checksCount: ciChecks.length,
        headSha,
      },
      "Fetched CI checks",
    );

    // Determine if this is a new commit (different from last reported)
    const isNewCommit = headSha && workspace.lastReportedCommitSha !== headSha;

    // Get previously reported failures (reset if new commit)
    const previouslyReportedNames = isNewCommit
      ? []
      : workspace.lastReportedCiFailures
        ? JSON.parse(workspace.lastReportedCiFailures)
        : [];

    // Build feedback message for agent (only CI failures, not comments)
    const { feedback, reportedFailureNames } = buildFeedbackMessage(
      ciChecks,
      previouslyReportedNames,
    );

    if (feedback) {
      logger.info(
        { workspaceId, workspaceName: workspace.name, prNumber },
        "Sending feedback to agent",
      );

      const sent = await sendToAgent({
        opencodeServerUrl: workspace.opencodeServerUrl,
        sessionId: workspace.activeSessionId,
        message: feedback,
        workspaceId,
        workspaceName: workspace.name,
        prNumber,
      });

      if (sent) {
        logger.info(
          { workspaceId, workspaceName: workspace.name, prNumber },
          "Feedback sent to agent",
        );
      }
    } else {
      logger.debug(
        { workspaceId, workspaceName: workspace.name, prNumber },
        "No new feedback to send",
      );
    }

    // Update workspace with latest CI status and check time
    const overallStatus = determineOverallStatus(ciChecks);
    await db
      .update(workspaces)
      .set({
        lastCiStatus: overallStatus,
        lastCheckedAt: new Date(),
        lastReportedCiFailures: JSON.stringify(reportedFailureNames),
        lastReportedCommitSha: headSha || workspace.lastReportedCommitSha,
      })
      .where(eq(workspaces.id, workspaceId));
  } catch (error) {
    logger.error(
      {
        workspaceId,
        prNumber,
        error: error instanceof Error ? error.message : "Unknown error",
      },
      "Error processing PR monitor job",
    );
    throw error;
  }
}

/**
 * Fetch PR status to check if it's still open, merged, or closed
 */
async function fetchPRStatus(
  owner: string,
  repo: string,
  prNumber: number,
  githubToken: string,
): Promise<{ state: string; merged: boolean } | null> {
  try {
    const output = execSync(
      `gh api repos/${owner}/${repo}/pulls/${prNumber} --jq '{state: .state, merged: .merged}'`,
      {
        env: { ...process.env, GH_TOKEN: githubToken },
        encoding: "utf-8",
        maxBuffer: 10 * 1024 * 1024,
      },
    );

    const pr = JSON.parse(output.trim());
    return {
      state: pr.state || "unknown",
      merged: pr.merged || false,
    };
  } catch (error) {
    // PR not found (404) or other error
    logger.debug(
      {
        owner,
        repo,
        prNumber,
        error: error instanceof Error ? error.message : "Unknown error",
      },
      "Failed to fetch PR status",
    );
    return null;
  }
}

/**
 * Fetch CI check status using gh CLI
 */
async function fetchCIStatus(
  owner: string,
  repo: string,
  prNumber: number,
  githubToken: string,
): Promise<{ checks: CICheck[]; headSha: string }> {
  try {
    // First, get the PR's HEAD commit SHA
    const prOutput = execSync(
      `gh api repos/${owner}/${repo}/pulls/${prNumber} --jq '.head.sha'`,
      {
        env: { ...process.env, GH_TOKEN: githubToken },
        encoding: "utf-8",
        maxBuffer: 10 * 1024 * 1024,
      },
    );

    const headSha = prOutput.trim().replace(/"/g, ""); // Remove quotes from JSON string

    if (!headSha) {
      logger.warn({ owner, repo, prNumber }, "No HEAD SHA found for PR");
      return { checks: [], headSha: "" };
    }

    // Now fetch check runs for this commit
    const output = execSync(
      `gh api repos/${owner}/${repo}/commits/${headSha}/check-runs --jq '.check_runs[]'`,
      {
        env: { ...process.env, GH_TOKEN: githubToken },
        encoding: "utf-8",
        maxBuffer: 10 * 1024 * 1024, // 10MB
      },
    );

    if (!output.trim()) {
      return { checks: [], headSha };
    }

    const checks: CICheck[] = [];
    const lines = output.trim().split("\n");

    for (const line of lines) {
      try {
        const check = JSON.parse(line);
        checks.push({
          id: check.id,
          name: check.name || "Unknown",
          status: check.status || "unknown",
          conclusion: check.conclusion,
          detailsUrl: check.html_url,
        });
      } catch {
        // Skip malformed JSON lines
      }
    }

    return { checks, headSha };
  } catch (error) {
    logger.error(
      {
        owner,
        repo,
        prNumber,
        error: error instanceof Error ? error.message : "Unknown error",
      },
      "Failed to fetch CI status",
    );
    return { checks: [], headSha: "" };
  }
}

/**
 * Build feedback message for agent based on CI status.
 * Only includes NEW failures that haven't been reported before.
 * Tracks failures by check NAME (not ID) so it works across CI runs.
 */
function buildFeedbackMessage(
  ciChecks: CICheck[],
  previouslyReportedNames: string[],
): {
  feedback: string | null;
  reportedFailureNames: string[];
} {
  const parts: string[] = [];

  // Check for CI failures - only NEW failures we haven't reported
  const failedChecks = ciChecks.filter(
    (check) =>
      check.status === "completed" &&
      check.conclusion &&
      !["success", "skipped", "neutral"].includes(check.conclusion) &&
      !previouslyReportedNames.includes(check.name), // Only new failures by NAME
  );

  // Track all current failure NAMES (both old and new)
  const allFailureNames = ciChecks
    .filter(
      (check) =>
        check.status === "completed" &&
        check.conclusion &&
        !["success", "skipped", "neutral"].includes(check.conclusion),
    )
    .map((check) => check.name);

  if (failedChecks.length > 0) {
    parts.push("## New CI Failures Detected\n");
    parts.push("The following CI checks have failed:\n");

    for (const check of failedChecks) {
      parts.push(
        `- **${check.name}**: ${check.conclusion}${check.detailsUrl ? ` ([details](${check.detailsUrl}))` : ""}`,
      );
    }

    parts.push(
      "\nPlease investigate these failures and fix any issues. You may need to run the tests locally or check the CI logs for more details.",
    );
  }

  return {
    feedback: parts.length > 0 ? parts.join("\n") : null,
    reportedFailureNames: allFailureNames, // Store all current failure names
  };
}

/**
 * Determine overall CI status from individual checks
 */
function determineOverallStatus(ciChecks: CICheck[]): string {
  if (ciChecks.length === 0) {
    return "unknown";
  }

  const hasFailure = ciChecks.some(
    (check) =>
      check.status === "completed" &&
      check.conclusion &&
      ["failure", "timed_out", "action_required"].includes(check.conclusion),
  );

  if (hasFailure) {
    return "failure";
  }

  const allCompleted = ciChecks.every((check) => check.status === "completed");
  const allSuccess = ciChecks.every(
    (check) =>
      check.status === "completed" &&
      check.conclusion &&
      ["success", "skipped", "neutral"].includes(check.conclusion),
  );

  if (allCompleted && allSuccess) {
    return "success";
  }

  return "pending";
}

// Create and export the worker
export const prMonitorWorker = new Worker<PrMonitorJobData>(
  "pr-monitor",
  processPrMonitor,
  {
    connection,
    concurrency: 5, // Process up to 5 workspaces concurrently
  },
);

prMonitorWorker.on("completed", (job) => {
  logger.info(
    {
      jobId: job.id,
      workspaceId: job.data.workspaceId,
      workspaceName: job.data.workspaceName,
      prNumber: job.data.prNumber,
    },
    "Job completed",
  );
});

prMonitorWorker.on("failed", (job, err) => {
  logger.error(
    {
      jobId: job?.id,
      workspaceId: job?.data.workspaceId,
      workspaceName: job?.data.workspaceName,
      prNumber: job?.data.prNumber,
      error: err.message,
    },
    "Job failed",
  );
});

logger.info("PR monitor worker initialized");
