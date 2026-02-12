import { and, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";

import { db, credentials } from "~/db/client";
import { getAuth } from "~/lib/auth-helpers";
import { createLogger } from "~/lib/logger";

const logger = createLogger("github:branches");

export const runtime = "nodejs";

interface GitHubBranch {
  name: string;
  commit: {
    sha: string;
  };
  protected: boolean;
}

// Extract owner and repo from GitHub URL
function parseGitHubUrl(url: string): { owner: string; repo: string } | null {
  // Handle both HTTPS and SSH URLs
  // https://github.com/owner/repo
  // https://github.com/owner/repo.git
  // git@github.com:owner/repo.git
  const httpsMatch = url.match(
    /github\.com\/([^/]+)\/([^/]+?)(?:\.git)?(?:\/)?$/,
  );
  if (httpsMatch) {
    return { owner: httpsMatch[1], repo: httpsMatch[2] };
  }

  const sshMatch = url.match(/git@github\.com:([^/]+)\/([^/]+?)(?:\.git)?$/);
  if (sshMatch) {
    return { owner: sshMatch[1], repo: sshMatch[2] };
  }

  return null;
}

// Fetch branches from GitHub API
export async function GET(request: NextRequest) {
  const authResult = await getAuth();
  if (!authResult.success) {
    return authResult.error;
  }

  const { user } = authResult.auth;
  const { searchParams } = new URL(request.url);
  const repoUrl = searchParams.get("repoUrl");

  if (!repoUrl) {
    return NextResponse.json(
      { error: "repoUrl query parameter is required" },
      { status: 400 },
    );
  }

  const parsed = parseGitHubUrl(repoUrl);
  if (!parsed) {
    return NextResponse.json(
      { error: "Invalid GitHub URL format" },
      { status: 400 },
    );
  }

  const { owner, repo } = parsed;

  // Get user's GitHub token if available (for private repos)
  const githubCredential = await db.query.credentials.findFirst({
    where: and(
      eq(credentials.userId, user.id),
      eq(credentials.type, "github_token"),
    ),
  });

  // encryptedValue is auto-decrypted by the encryptedText type
  const githubToken = githubCredential?.encryptedValue ?? null;

  try {
    const headers: Record<string, string> = {
      Accept: "application/vnd.github.v3+json",
      "User-Agent": "Fab-Workspace",
    };

    if (githubToken) {
      headers["Authorization"] = `Bearer ${githubToken}`;
    }

    // Fetch all branches with pagination
    const allBranches: GitHubBranch[] = [];
    let url: string | null =
      `https://api.github.com/repos/${owner}/${repo}/branches?per_page=100`;

    while (url) {
      const response: Response = await fetch(url, { headers });

      if (!response.ok) {
        if (response.status === 404) {
          return NextResponse.json(
            { error: "Repository not found or not accessible" },
            { status: 404 },
          );
        }
        if (response.status === 401 || response.status === 403) {
          return NextResponse.json(
            {
              error:
                "Not authorized to access this repository. Please add a GitHub token in Settings.",
            },
            { status: 403 },
          );
        }
        throw new Error(`GitHub API error: ${response.status}`);
      }

      const branches: GitHubBranch[] = await response.json();
      allBranches.push(...branches);

      // Parse Link header for next page
      const linkHeader: string | null = response.headers.get("Link");
      url = null;
      if (linkHeader) {
        const nextMatch: RegExpMatchArray | null = linkHeader.match(
          /<([^>]+)>;\s*rel="next"/,
        );
        if (nextMatch) {
          url = nextMatch[1];
        }
      }
    }

    // Sort branches: main/master first, then alphabetically
    const sortedBranches = allBranches
      .map((b) => b.name)
      .sort((a, b) => {
        if (a === "main") return -1;
        if (b === "main") return 1;
        if (a === "master") return -1;
        if (b === "master") return 1;
        return a.localeCompare(b);
      });

    logger.info(
      { owner, repo, branchCount: sortedBranches.length },
      "Fetched branches",
    );

    return NextResponse.json({ branches: sortedBranches });
  } catch (error) {
    logger.error({ error, owner, repo }, "Failed to fetch branches");
    return NextResponse.json(
      { error: "Failed to fetch branches from GitHub" },
      { status: 500 },
    );
  }
}
