import { execSync } from "child_process";

import { createLogger } from "./logger";

const logger = createLogger("fetch-pr-for-branch");

export interface PRInfo {
  url: string;
  number: number;
  title: string;
  state: string;
}

/**
 * Fetch PR information for a branch using gh CLI.
 * Returns null if no PR exists for the branch.
 */
export async function fetchPRForBranch(
  repoUrl: string,
  branch: string,
  githubToken?: string,
): Promise<PRInfo | null> {
  try {
    // Extract owner/repo from URL
    // Example: https://github.com/owner/repo.git
    const match = repoUrl.match(/github\.com[/:]([^/]+)\/([^/.]+)/);
    if (!match) {
      logger.warn({ repoUrl }, "Could not parse GitHub repo URL");
      return null;
    }

    const [, owner, repo] = match;

    logger.info({ owner, repo, branch }, "Checking for existing PR");

    // Use gh CLI to find PRs for this branch
    const env = { ...process.env };
    if (githubToken) {
      env.GH_TOKEN = githubToken;
    }

    const output = execSync(
      `gh pr list --repo ${owner}/${repo} --head ${branch} --state open --json number,url,title,state --limit 1`,
      {
        env,
        encoding: "utf-8",
        maxBuffer: 10 * 1024 * 1024, // 10MB
      },
    );

    const prs = JSON.parse(output.trim());

    if (!Array.isArray(prs) || prs.length === 0) {
      logger.info({ owner, repo, branch }, "No open PR found for branch");
      return null;
    }

    const pr = prs[0];
    logger.info(
      { owner, repo, branch, prNumber: pr.number },
      "Found existing PR for branch",
    );

    return {
      url: pr.url,
      number: pr.number,
      title: pr.title,
      state: pr.state,
    };
  } catch (error) {
    logger.error(
      {
        repoUrl,
        branch,
        error: error instanceof Error ? error.message : "Unknown error",
      },
      "Failed to fetch PR for branch",
    );
    return null;
  }
}
