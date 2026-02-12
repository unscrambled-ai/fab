import { and, eq, isNull, isNotNull, desc } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { db, workspaces, repos, credentials } from "~/db/client";
import { AI_MODELS, DEFAULT_AI_MODEL } from "~/db/schema/workspaces";
import { validateApiKey } from "~/lib/apiKey";
import { getAuth } from "~/lib/auth-helpers";
import { generateWorkspaceName } from "~/lib/generateWorkspaceName";
import { createLogger } from "~/lib/logger";
import { provisionWorkspace } from "~/lib/provisioner";

const logger = createLogger("workspaces");

export const runtime = "nodejs";

// Helper to get user - supports session auth and API key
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

const validModelIds = AI_MODELS.map((m) => m.id) as [string, ...string[]];

const createWorkspaceSchema = z.object({
  name: z
    .string()
    .min(1)
    .max(100)
    .regex(/^[a-z0-9-]+$/, {
      message: "Name must be lowercase alphanumeric with hyphens only",
    })
    .optional(),
  prompt: z.string().min(1).max(10000),
  repoId: z.string().uuid().optional().nullable(),
  baseBranch: z.string().default("main"),
  model: z.enum(validModelIds).optional().default(DEFAULT_AI_MODEL),
  // For container provisioning
  repoUrl: z.string().url().optional(),
  provision: z.boolean().optional().default(false),
});

// List workspaces
export async function GET(request: NextRequest) {
  const { user, error } = await getUser(request);
  if (!user) return error;

  const searchParams = request.nextUrl.searchParams;
  const includeArchived = searchParams.get("includeArchived") === "true";
  const archivedOnly = searchParams.get("archivedOnly") === "true";

  let workspaceList;

  if (archivedOnly) {
    // Only show archived workspaces
    workspaceList = await db
      .select({
        workspace: workspaces,
        repo: repos,
      })
      .from(workspaces)
      .leftJoin(repos, eq(workspaces.repoId, repos.id))
      .where(
        and(eq(workspaces.userId, user.id), isNotNull(workspaces.archivedAt)),
      )
      .orderBy(desc(workspaces.archivedAt));
  } else if (includeArchived) {
    // Show all workspaces
    workspaceList = await db
      .select({
        workspace: workspaces,
        repo: repos,
      })
      .from(workspaces)
      .leftJoin(repos, eq(workspaces.repoId, repos.id))
      .where(eq(workspaces.userId, user.id))
      .orderBy(desc(workspaces.createdAt));
  } else {
    // Show only unarchived workspaces (default)
    workspaceList = await db
      .select({
        workspace: workspaces,
        repo: repos,
      })
      .from(workspaces)
      .leftJoin(repos, eq(workspaces.repoId, repos.id))
      .where(and(eq(workspaces.userId, user.id), isNull(workspaces.archivedAt)))
      .orderBy(desc(workspaces.createdAt));
  }

  return NextResponse.json({
    workspaces: workspaceList.map(({ workspace, repo }) => ({
      ...workspace,
      repo,
    })),
  });
}

// Create workspace
export async function POST(request: NextRequest) {
  const { user, error } = await getUser(request);
  if (!user) return error;

  const body = await request.json();
  const parsed = createWorkspaceSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.errors[0]?.message ?? "Invalid input" },
      { status: 400 },
    );
  }

  const data = parsed.data;

  // Generate name if not provided
  let workspaceName = data.name;
  if (!workspaceName) {
    // If working on a non-main/master branch, use the branch name directly
    if (
      data.baseBranch &&
      data.baseBranch !== "main" &&
      data.baseBranch !== "master"
    ) {
      // Add timestamp suffix for uniqueness
      workspaceName = `${data.baseBranch}-${Date.now().toString(36)}${Math.random().toString(36).substring(2, 5)}`;
    } else {
      // Otherwise, use AI to generate a smart name based on the prompt
      const anthropicCredential = await db.query.credentials.findFirst({
        where: and(
          eq(credentials.userId, user.id),
          eq(credentials.type, "anthropic_api_key"),
        ),
      });

      const nameResult = await generateWorkspaceName({
        prompt: data.prompt,
        anthropicApiKey: anthropicCredential?.encryptedValue,
        baseBranch: data.baseBranch,
      });
      workspaceName = nameResult.name;
    }
  }

  // Verify the repo exists and belongs to the user (if provided)
  if (data.repoId) {
    const repoResults = await db
      .select()
      .from(repos)
      .where(and(eq(repos.id, data.repoId), eq(repos.userId, user.id)))
      .limit(1);

    if (repoResults.length === 0) {
      return NextResponse.json({ error: "Repo not found" }, { status: 404 });
    }
  }

  // Check if workspace with same name exists for this user (including archived)
  const existing = await db
    .select()
    .from(workspaces)
    .where(
      and(eq(workspaces.userId, user.id), eq(workspaces.name, workspaceName)),
    )
    .limit(1);

  if (existing.length > 0) {
    return NextResponse.json(
      { error: "Workspace with this name already exists" },
      { status: 400 },
    );
  }

  const [workspace] = await db
    .insert(workspaces)
    .values({
      name: workspaceName,
      prompt: data.prompt,
      baseBranch: data.baseBranch,
      model: data.model,
      repoId: data.repoId ?? null,
      userId: user.id,
      status: data.provision ? "starting" : "stopped",
    })
    .returning();

  logger.info(
    { userId: user.id, workspaceId: workspace.id, name: workspace.name },
    "Workspace created",
  );

  // Trigger provisioning if requested
  if (data.provision && data.repoUrl) {
    // Get GitHub token for private repos
    let githubToken: string | undefined;
    const credential = await db.query.credentials.findFirst({
      where: and(
        eq(credentials.userId, user.id),
        eq(credentials.type, "github_token"),
      ),
    });
    if (credential) {
      // encryptedValue is auto-decrypted by the encryptedText type
      githubToken = credential.encryptedValue;
    }

    // Run provisioning in background (don't await)
    logger.info(
      { workspaceId: workspace.id, repoUrl: data.repoUrl },
      "Starting background provisioning",
    );
    provisionWorkspace({
      workspaceId: workspace.id,
      repoUrl: data.repoUrl,
      branch: data.baseBranch,
      githubToken,
      userId: user.id,
    }).catch((err) => {
      logger.error(
        { workspaceId: workspace.id, error: err.message, stack: err.stack },
        "Background provisioning failed",
      );
    });
  }

  return NextResponse.json({ workspace }, { status: 201 });
}
