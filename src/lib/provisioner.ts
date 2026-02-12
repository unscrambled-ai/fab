import { exec } from "child_process";
import { createHash } from "crypto";
import * as fs from "fs";
import * as path from "path";
import { promisify } from "util";

import { eq, and } from "drizzle-orm";
import * as yaml from "yaml";

import { db, workspaces, credentials } from "~/db/client";
import { DEFAULT_AI_MODEL } from "~/db/schema/workspaces";
import { fetchPRForBranch } from "~/lib/fetchPRForBranch";
import { createLogger } from "~/lib/logger";

const execAsync = promisify(exec);
const logger = createLogger("provisioner");

// Generate a stable base image name from repo URL and Dockerfile content
// Including Dockerfile content ensures cache is invalidated when Dockerfile changes
function getBaseImageName(repoUrl: string, dockerfileContent?: string): string {
  const hashInput = dockerfileContent
    ? `${repoUrl}:${dockerfileContent}`
    : repoUrl;
  const hash = createHash("sha256")
    .update(hashInput)
    .digest("hex")
    .slice(0, 12);
  return `fab-base-${hash}`;
}

// Generate a stable provisioned image name that includes all factors that affect
// the provisioned state (Dockerfile, lockfile, config). This allows us to skip
// clone and init commands when nothing has changed.
function getProvisionedImageName(
  repoUrl: string,
  branch: string,
  dockerfileContent: string,
  lockfileContent: string | null,
  configContent: string | null,
): string {
  const hashInput = [
    repoUrl,
    branch,
    dockerfileContent,
    lockfileContent || "",
    configContent || "",
  ].join(":");
  const hash = createHash("sha256")
    .update(hashInput)
    .digest("hex")
    .slice(0, 12);
  return `fab-provisioned-${hash}`;
}

// Check if a Docker image exists
async function imageExists(imageName: string): Promise<boolean> {
  try {
    await execAsync(`docker image inspect ${imageName} 2>/dev/null`);
    return true;
  } catch {
    return false;
  }
}

interface FabServerConfig {
  command?: string;
  port?: number;
  description?: string;
}

interface FabConfig {
  init?: string[];
  env?: Record<string, string>;
  servers?: Record<string, FabServerConfig>;
  ai?: {
    port?: number;
    model?: string;
  };
}

interface MappedServer {
  name: string;
  description?: string;
  command?: string;
  internalPort: number;
  externalPort: number;
  url: string;
}

interface ProvisionOptions {
  workspaceId: string;
  repoUrl: string;
  branch: string;
  githubToken?: string;
  userId?: string;
}

async function updateWorkspace(
  workspaceId: string,
  data: {
    status?: string;
    vmLogs?: string;
    errorMessage?: string;
    opencodePort?: number;
    opencodeServerUrl?: string;
    opencodePassword?: string;
    servers?: string; // JSON string of MappedServer[]
    prUrl?: string;
    prNumber?: number;
    lastCheckedAt?: Date;
  },
) {
  await db
    .update(workspaces)
    .set({ ...data, updatedAt: new Date() })
    .where(eq(workspaces.id, workspaceId));
}

async function appendLog(workspaceId: string, message: string) {
  const workspace = await db.query.workspaces.findFirst({
    where: eq(workspaces.id, workspaceId),
  });
  const currentLogs = workspace?.vmLogs || "";
  const newLogs = currentLogs + message + "\n";
  await updateWorkspace(workspaceId, { vmLogs: newLogs });
}

async function runCommand(
  cmd: string,
  options: { cwd?: string; timeout?: number } = {},
): Promise<string> {
  const { stdout } = await execAsync(cmd, {
    cwd: options.cwd,
    maxBuffer: 50 * 1024 * 1024, // 50MB buffer for large outputs
    timeout: options.timeout ?? 600000, // 10 minute default timeout
  });
  return stdout;
}

// Get Anthropic API key from user credentials
async function getAnthropicApiKey(userId: string): Promise<string | null> {
  const result = await db
    .select()
    .from(credentials)
    .where(
      and(
        eq(credentials.userId, userId),
        eq(credentials.type, "anthropic_api_key"),
      ),
    )
    .limit(1);

  if (result.length === 0) {
    return null;
  }

  // encryptedValue is auto-decrypted by the encryptedText type
  return result[0].encryptedValue;
}

export async function provisionWorkspace(
  options: ProvisionOptions,
): Promise<void> {
  const { workspaceId, repoUrl, branch, githubToken, userId } = options;

  logger.info(
    { workspaceId, repoUrl, branch },
    "Starting workspace provisioning",
  );

  try {
    logger.debug({ workspaceId }, "Updating workspace status to starting");
    await updateWorkspace(workspaceId, { status: "starting", vmLogs: "" });
    logger.debug({ workspaceId }, "Status updated, appending logs");
    await appendLog(
      workspaceId,
      `[PROVISION] Starting provisioning for ${repoUrl}`,
    );
    await appendLog(workspaceId, `[PROVISION] Branch: ${branch}`);
    logger.debug({ workspaceId }, "Initial logs appended");

    // Get workspace details
    const workspace = await db.query.workspaces.findFirst({
      where: eq(workspaces.id, workspaceId),
    });

    if (!workspace) {
      throw new Error("Workspace not found");
    }

    const containerName = `fab-${workspace.id}`;
    const imageName = `fab-${workspace.id}`;

    // Clone the repo to a temp directory to get the Dockerfile and config
    const tempDir = `/tmp/fab-${workspaceId}`;
    await appendLog(
      workspaceId,
      `[CLONE] Cloning repository to build image...`,
    );

    // Build clone URL with token if available
    let cloneUrl = repoUrl;
    if (githubToken && repoUrl.startsWith("https://github.com/")) {
      cloneUrl = repoUrl.replace(
        "https://github.com/",
        `https://${githubToken}@github.com/`,
      );
    }

    try {
      // Clean up any existing temp dir
      if (fs.existsSync(tempDir)) {
        logger.debug({ tempDir }, "Cleaning up existing temp dir");
        fs.rmSync(tempDir, { recursive: true });
      }

      // Clone repo
      logger.debug({ tempDir }, "Cloning repo to temp dir");
      logger.debug(
        { cloneUrl: cloneUrl.replace(/\/\/[^@]+@/, "//***@") },
        "Clone URL (redacted)",
      );
      const cloneOutput = await runCommand(
        `git clone --branch ${branch} --depth 1 ${cloneUrl} ${tempDir}`,
      );
      logger.debug("Clone succeeded");
      await appendLog(workspaceId, cloneOutput);
    } catch (err: any) {
      logger.error({ error: err.message }, "Clone failed");
      await appendLog(
        workspaceId,
        `[ERROR] Failed to clone repository: ${err.message}`,
      );
      await updateWorkspace(workspaceId, {
        status: "failed",
        errorMessage: "Failed to clone repository",
      });
      return;
    }

    // Check for .fab/Dockerfile
    const dockerfilePath = path.join(tempDir, ".fab", "Dockerfile");
    if (!fs.existsSync(dockerfilePath)) {
      await appendLog(
        workspaceId,
        `[ERROR] No .fab/Dockerfile found in repository`,
      );
      await updateWorkspace(workspaceId, {
        status: "failed",
        errorMessage: "No .fab/Dockerfile found",
      });
      return;
    }

    // Load config from .fab/config.yaml
    let config: FabConfig = {};
    const configPath = path.join(tempDir, ".fab", "config.yaml");
    if (fs.existsSync(configPath)) {
      const configContent = fs.readFileSync(configPath, "utf-8");
      config = yaml.parse(configContent) as FabConfig;
      await appendLog(workspaceId, `[CONFIG] Loaded .fab/config.yaml`);
    }

    // Read Dockerfile content for cache key
    const dockerfileContent = fs.readFileSync(dockerfilePath, "utf-8");

    // Read lockfile content for provisioned cache key (if exists)
    const lockfilePath = path.join(tempDir, "pnpm-lock.yaml");
    const lockfileContent = fs.existsSync(lockfilePath)
      ? fs.readFileSync(lockfilePath, "utf-8")
      : null;

    // Read config content for provisioned cache key
    const configContent = fs.existsSync(configPath)
      ? fs.readFileSync(configPath, "utf-8")
      : null;

    // Check for fully provisioned image (includes clone + init commands)
    const provisionedImageName = getProvisionedImageName(
      repoUrl,
      branch,
      dockerfileContent,
      lockfileContent,
      configContent,
    );
    const hasProvisionedImage = await imageExists(provisionedImageName);

    // Track whether we're using a provisioned image (skip clone/init if so)
    let usingProvisionedImage = false;

    if (hasProvisionedImage) {
      // Reuse fully provisioned image - skip clone and init!
      await appendLog(
        workspaceId,
        `[BUILD] Using cached provisioned image: ${provisionedImageName}`,
      );
      await appendLog(
        workspaceId,
        `[BUILD] Skipping clone and init commands (already in image)`,
      );
      await runCommand(`docker tag ${provisionedImageName} ${imageName}`);
      usingProvisionedImage = true;
    } else {
      // Check for cached base image (per repo + Dockerfile content)
      // Including Dockerfile content ensures cache invalidation when Dockerfile changes
      const baseImageName = getBaseImageName(repoUrl, dockerfileContent);
      const hasBaseImage = await imageExists(baseImageName);

      if (hasBaseImage) {
        // Reuse cached base image
        await appendLog(
          workspaceId,
          `[BUILD] Using cached base image: ${baseImageName}`,
        );
        // Tag it with the workspace-specific name
        await runCommand(`docker tag ${baseImageName} ${imageName}`);
      } else {
        // Build Docker image
        await appendLog(
          workspaceId,
          `[BUILD] Building Docker image: ${imageName}`,
        );
        try {
          const buildOutput = await runCommand(
            `docker build -t ${imageName} -f ${dockerfilePath} ${tempDir}`,
            { cwd: tempDir },
          );
          await appendLog(workspaceId, buildOutput);
          await appendLog(workspaceId, `[BUILD] Image built successfully`);

          // Cache as base image for future workspaces
          await runCommand(`docker tag ${imageName} ${baseImageName}`);
          await appendLog(
            workspaceId,
            `[BUILD] Cached as base image: ${baseImageName}`,
          );
        } catch (err: any) {
          const errorOutput =
            err.stdout?.toString() || err.stderr?.toString() || err.message;
          await appendLog(workspaceId, `[BUILD ERROR] ${errorOutput}`);
          await updateWorkspace(workspaceId, {
            status: "failed",
            errorMessage: "Failed to build Docker image",
          });
          return;
        }
      }
    }

    // Stop and remove any existing container with same name
    try {
      await runCommand(`docker stop ${containerName} 2>/dev/null || true`);
      await runCommand(`docker rm ${containerName} 2>/dev/null || true`);
    } catch {
      // Ignore errors - container might not exist
    }

    // Run the container
    await appendLog(
      workspaceId,
      `[CONTAINER] Starting container: ${containerName}`,
    );
    const opencodeInternalPort = config.ai?.port ?? 4096;
    const opencodeExternalPort = 10000 + Math.floor(Math.random() * 50000);

    // Map all configured servers to external ports
    const mappedServers: MappedServer[] = [];
    if (config.servers) {
      for (const [name, serverConfig] of Object.entries(config.servers)) {
        const internalPort = serverConfig.port ?? 3000;
        const externalPort = 10000 + Math.floor(Math.random() * 50000);
        mappedServers.push({
          name,
          description: serverConfig.description,
          command: serverConfig.command,
          internalPort,
          externalPort,
          url: `http://localhost:${externalPort}`,
        });
      }
    }
    // If no servers configured, add a default dev server
    if (mappedServers.length === 0) {
      const externalPort = 10000 + Math.floor(Math.random() * 50000);
      mappedServers.push({
        name: "dev",
        description: "Development server",
        command: "pnpm dev",
        internalPort: 3000,
        externalPort,
        url: `http://localhost:${externalPort}`,
      });
    }

    // Get Anthropic API key from user credentials
    const effectiveUserId = userId || workspace.userId;
    let anthropicApiKey: string | null = null;
    if (effectiveUserId) {
      anthropicApiKey = await getAnthropicApiKey(effectiveUserId);
      if (anthropicApiKey) {
        await appendLog(
          workspaceId,
          `[AI] Anthropic API key found, OpenCode will be enabled`,
        );
      } else {
        await appendLog(
          workspaceId,
          `[AI] No Anthropic API key found, OpenCode will be disabled`,
        );
      }
    }

    // Note: We don't set OPENCODE_SERVER_PASSWORD because browsers block
    // username:password@ URLs in iframes. OpenCode runs without auth for local dev.
    // For production, consider a reverse proxy with proper auth.

    // Write env vars to a temp file (more secure than command line)
    const envFileContent: string[] = [];
    // Always set FAB=true so the guest OS knows it's running in a Fab workspace
    envFileContent.push("FAB=true");
    if (githubToken) {
      envFileContent.push(`GITHUB_TOKEN=${githubToken}`);
    }
    if (anthropicApiKey) {
      envFileContent.push(`ANTHROPIC_API_KEY=${anthropicApiKey}`);
    }
    if (config.env) {
      for (const [k, v] of Object.entries(config.env)) {
        envFileContent.push(`${k}=${v}`);
      }
    }
    // Add trusted origins for auth - include all external server URLs
    // This allows the app's auth system to accept requests from the external ports
    const trustedOrigins = mappedServers.map(
      (s) => `http://localhost:${s.externalPort}`,
    );
    if (trustedOrigins.length > 0) {
      envFileContent.push(`TRUSTED_ORIGINS=${trustedOrigins.join(",")}`);
      // Also set NEXT_PUBLIC_APP_URL to the first server (usually the dev server)
      envFileContent.push(`NEXT_PUBLIC_APP_URL=${trustedOrigins[0]}`);
    }
    const envFilePath = `/tmp/fab-env-${workspaceId}`;
    fs.writeFileSync(envFilePath, envFileContent.join("\n"));
    fs.chmodSync(envFilePath, 0o600); // Restrict to owner read/write only

    try {
      // Build port mappings for all servers
      const portMappings: string[] = [];
      for (const server of mappedServers) {
        portMappings.push(`-p ${server.externalPort}:${server.internalPort}`);
      }
      // Add OpenCode port mapping if Anthropic API key is available
      if (anthropicApiKey) {
        portMappings.push(`-p ${opencodeExternalPort}:${opencodeInternalPort}`);
      }
      const runCmd = `docker run -d --name ${containerName} ${portMappings.join(" ")} --env-file ${envFilePath} ${imageName}`;
      logger.debug(
        { containerName },
        "Running docker container (env file redacted)",
      );
      await runCommand(runCmd);
      // Clean up env file immediately after container starts
      fs.unlinkSync(envFilePath);

      // Log all mapped servers
      for (const server of mappedServers) {
        await appendLog(
          workspaceId,
          `[CONTAINER] ${server.name} server: ${server.url} (internal port ${server.internalPort})`,
        );
      }
      if (anthropicApiKey) {
        await appendLog(
          workspaceId,
          `[CONTAINER] OpenCode port mapped: ${opencodeExternalPort} -> ${opencodeInternalPort}`,
        );
      }
    } catch (err: any) {
      // Clean up env file on error
      try {
        fs.unlinkSync(envFilePath);
      } catch {}
      const errorOutput =
        err.stdout?.toString() || err.stderr?.toString() || err.message;
      logger.error({ error: errorOutput }, "Container start failed");
      await appendLog(workspaceId, `[CONTAINER ERROR] ${errorOutput}`);
      await updateWorkspace(workspaceId, {
        status: "failed",
        errorMessage: "Failed to start container",
      });
      return;
    }

    // Clone the repository inside the container (skip if using provisioned image)
    if (!usingProvisionedImage) {
      await appendLog(
        workspaceId,
        `[CLONE] Cloning repository into container...`,
      );
      try {
        await runCommand(
          `docker exec ${containerName} git clone --branch ${branch} ${cloneUrl} /workspace`,
        );
        await appendLog(workspaceId, `[CLONE] Repository cloned to /workspace`);
      } catch (err: any) {
        await appendLog(
          workspaceId,
          `[CLONE ERROR] Failed to clone into container`,
        );
        await updateWorkspace(workspaceId, {
          status: "failed",
          errorMessage: "Failed to clone repository into container",
        });
        return;
      }
    }

    // Configure git
    await runCommand(
      `docker exec ${containerName} git config --global user.email "fab@example.com"`,
    );
    await runCommand(
      `docker exec ${containerName} git config --global user.name "Fab Agent"`,
    );

    // Branch strategy:
    // - If starting from main/master: Create new branch with workspace name
    // - If starting from existing branch: Stay on that branch, work on existing PR
    if (!usingProvisionedImage) {
      const isMainBranch = branch === "main" || branch === "master";

      if (isMainBranch) {
        // Scenario 1: Starting from main - create new branch with workspace name
        await appendLog(
          workspaceId,
          `[GIT] Creating new branch from ${branch}: ${workspace.name}`,
        );
        try {
          await runCommand(
            `docker exec -w /workspace ${containerName} git checkout -b ${workspace.name}`,
          );
          await appendLog(
            workspaceId,
            `[GIT] Created and checked out new branch: ${workspace.name}`,
          );
        } catch (err: any) {
          await appendLog(
            workspaceId,
            `[GIT ERROR] Could not create branch ${workspace.name}: ${err.message}`,
          );
          // This shouldn't happen with unique workspace names, but don't fail provisioning
        }
      } else {
        // Scenario 2: Starting from existing branch - stay on it
        await appendLog(
          workspaceId,
          `[GIT] Working on existing branch: ${branch}`,
        );
        // We're already on the right branch from the clone, no action needed
      }

      // Verify which branch we're actually on
      try {
        const currentBranch = await runCommand(
          `docker exec -w /workspace ${containerName} git branch --show-current`,
        );
        const branchName = currentBranch.trim();
        await appendLog(workspaceId, `[GIT] Current branch: ${branchName}`);

        // Store the actual working branch in the database
        await db
          .update(workspaces)
          .set({ workingBranch: branchName })
          .where(eq(workspaces.id, workspaceId));
      } catch (err: any) {
        await appendLog(
          workspaceId,
          `[GIT WARNING] Could not determine current branch: ${err.message}`,
        );
      }
    }

    // Run init commands (skip if using provisioned image)
    if (!usingProvisionedImage && config.init && config.init.length > 0) {
      await appendLog(workspaceId, `[INIT] Running init commands...`);
      for (const cmd of config.init) {
        await appendLog(workspaceId, `[INIT] $ ${cmd}`);
        try {
          const output = await runCommand(
            `docker exec -w /workspace ${containerName} bash -c "${cmd.replace(/"/g, '\\"')}"`,
            { timeout: 900000 }, // 15 min timeout for init commands
          );
          await appendLog(workspaceId, output);
        } catch (err: any) {
          const stdout = err.stdout?.toString() || "";
          const stderr = err.stderr?.toString() || "";
          const errorOutput = stdout + stderr || err.message;
          await appendLog(workspaceId, `[INIT ERROR] ${errorOutput}`);
          await updateWorkspace(workspaceId, {
            status: "failed",
            errorMessage: `Init command failed: ${cmd}`,
          });
          return;
        }
      }
      await appendLog(workspaceId, `[INIT] All init commands completed`);

      // Commit the container state as a provisioned image for future use
      // This caches the state after clone + init commands, so subsequent
      // workspaces with the same config can start instantly
      await appendLog(
        workspaceId,
        `[CACHE] Saving provisioned state for future use...`,
      );
      try {
        await runCommand(
          `docker commit ${containerName} ${provisionedImageName}`,
        );
        await appendLog(
          workspaceId,
          `[CACHE] Provisioned image saved: ${provisionedImageName}`,
        );
      } catch (err: any) {
        // Don't fail provisioning if caching fails, just log it
        await appendLog(
          workspaceId,
          `[CACHE] Warning: Failed to cache provisioned image: ${err.message}`,
        );
      }
    }

    // Start configured servers
    for (const server of mappedServers) {
      if (server.command) {
        await appendLog(
          workspaceId,
          `[SERVER] Starting ${server.name}: ${server.command}`,
        );
        try {
          // Diagnostic: Check what's using the port before we try to start
          try {
            const portCheck = await runCommand(
              `docker exec ${containerName} bash -c "ss -tlnp 'sport = :${server.internalPort}' 2>/dev/null || echo 'ss not available'"`,
              { timeout: 5000 },
            );
            if (portCheck.trim() && !portCheck.includes("ss not available")) {
              await appendLog(
                workspaceId,
                `[SERVER] Port ${server.internalPort} status before kill: ${portCheck.trim().replace(/\n/g, " | ")}`,
              );
            }
          } catch {
            // Ignore diagnostic errors
          }

          // Kill any existing process using the server's port first
          // This ensures clean startup even with cached provisioned images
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
              await appendLog(
                workspaceId,
                `[SERVER] WARNING: Port ${server.internalPort} still in use after kill: ${portStatus.replace(/\n/g, " | ")}`,
              );
            }
          } catch {
            // Ignore diagnostic errors
          }

          // Start server in background with nohup so it survives
          // Note: docker exec -d already runs in detached mode
          // We wrap the command in bash -c to ensure the entire pipeline is protected by nohup
          // (otherwise nohup would only apply to the first command in a && chain)
          const escapedCommand = server.command.replace(/"/g, '\\"');
          await runCommand(
            `docker exec -d -w /workspace ${containerName} bash -lc 'nohup bash -c "${escapedCommand}" > /tmp/${server.name}.log 2>&1'`,
          );
          await appendLog(
            workspaceId,
            `[SERVER] ${server.name} started on port ${server.internalPort} -> ${server.url}`,
          );
        } catch (err: any) {
          await appendLog(
            workspaceId,
            `[SERVER] Warning: Failed to start ${server.name}: ${err.message}`,
          );
          // Don't fail provisioning for server start failures
        }
      }
    }

    // Check if there's an existing PR for this branch
    if (branch && branch !== "main" && branch !== "master" && githubToken) {
      await appendLog(
        workspaceId,
        `[PR] Checking if branch ${branch} has an existing PR...`,
      );
      try {
        const prInfo = await fetchPRForBranch(repoUrl, branch, githubToken);
        if (prInfo) {
          await appendLog(
            workspaceId,
            `[PR] Found existing PR #${prInfo.number}: ${prInfo.title}`,
          );
          await updateWorkspace(workspaceId, {
            prUrl: prInfo.url,
            prNumber: prInfo.number,
            lastCheckedAt: new Date(),
          });
          await appendLog(
            workspaceId,
            `[PR] PR registered - monitoring will begin automatically`,
          );
        } else {
          await appendLog(
            workspaceId,
            `[PR] No existing PR found for branch ${branch}`,
          );
        }
      } catch (err: any) {
        await appendLog(
          workspaceId,
          `[PR] Failed to check for existing PR: ${err.message}`,
        );
        // Don't fail provisioning, just continue
      }
    }

    // Configure OpenCode if Anthropic API key is available
    let opencodeServerUrl: string | null = null;
    if (anthropicApiKey) {
      await appendLog(workspaceId, `[AI] Configuring OpenCode...`);

      // Create opencode.json config file in /workspace
      // Include server config with CORS for iframe embedding and terminal access
      // Use model from workspace (user selection) or fall back to default
      const opencodeConfig = {
        $schema: "https://opencode.ai/config.json",
        model: workspace.model ?? DEFAULT_AI_MODEL,
        provider: {
          anthropic: {
            options: {
              apiKey: "{env:ANTHROPIC_API_KEY}",
            },
          },
        },
        server: {
          port: opencodeInternalPort,
          hostname: "0.0.0.0",
          // Allow CORS from common development origins and the container's external URL
          cors: [
            "http://localhost:3000",
            "http://localhost:3001",
            "http://127.0.0.1:3000",
            "http://127.0.0.1:3001",
            `http://localhost:${opencodeExternalPort}`,
          ],
        },
      };

      try {
        const configJson = JSON.stringify(opencodeConfig, null, 2);
        // Write config to container using base64 to avoid shell escaping issues
        const base64Config = Buffer.from(configJson).toString("base64");
        await runCommand(
          `docker exec ${containerName} bash -c "echo '${base64Config}' | base64 -d > /workspace/opencode.json"`,
        );
        await appendLog(workspaceId, `[AI] Created opencode.json config`);

        // Kill any existing OpenCode process (may have been started by Dockerfile)
        await runCommand(
          `docker exec ${containerName} pkill -9 -f 'opencode serve' || true`,
        );
        await new Promise((resolve) => setTimeout(resolve, 1000));

        // Start OpenCode server fresh with the new config
        await appendLog(workspaceId, `[AI] Starting OpenCode server...`);
        await runCommand(
          `docker exec -d -w /workspace ${containerName} bash -c "opencode serve --hostname 0.0.0.0 --port ${opencodeInternalPort}"`,
        );

        // Wait for OpenCode server to be ready (with timeout)
        let serverReady = false;
        for (let i = 0; i < 30; i++) {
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

        if (serverReady) {
          opencodeServerUrl = `http://localhost:${opencodeExternalPort}`;
          await appendLog(
            workspaceId,
            `[AI] OpenCode server is ready on port ${opencodeExternalPort}`,
          );

          // Send the workspace prompt to OpenCode to start the session
          try {
            await appendLog(workspaceId, `[AI] Creating OpenCode session...`);

            // Create a new session
            const sessionRes = await fetch(
              `http://localhost:${opencodeExternalPort}/session`,
              {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ title: workspace.name }),
              },
            );

            if (sessionRes.ok) {
              const session = await sessionRes.json();
              await appendLog(
                workspaceId,
                `[AI] Session created: ${session.id}`,
              );

              // Store the session ID so we can send messages to it later
              await db
                .update(workspaces)
                .set({ activeSessionId: session.id })
                .where(eq(workspaces.id, workspaceId));

              // Send the workspace prompt asynchronously
              await appendLog(
                workspaceId,
                `[AI] Sending prompt to OpenCode...`,
              );

              // Get the working branch we're actually on
              const updatedWorkspace = await db.query.workspaces.findFirst({
                where: eq(workspaces.id, workspaceId),
              });
              const workingBranch =
                updatedWorkspace?.workingBranch || workspace.name;

              // Enhance the prompt to instruct the agent which branch to use
              const enhancedPrompt = `${workspace.prompt}

IMPORTANT: When you create commits and push to the remote repository, please use the branch name: ${workingBranch}`;

              const promptRes = await fetch(
                `http://localhost:${opencodeExternalPort}/session/${session.id}/prompt_async`,
                {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    parts: [{ type: "text", text: enhancedPrompt }],
                  }),
                },
              );

              if (promptRes.ok || promptRes.status === 204) {
                await appendLog(
                  workspaceId,
                  `[AI] Prompt sent successfully - OpenCode is now working on the task`,
                );
              } else {
                await appendLog(
                  workspaceId,
                  `[AI] Failed to send prompt: ${promptRes.status} ${promptRes.statusText}`,
                );
              }
            } else {
              await appendLog(
                workspaceId,
                `[AI] Failed to create session: ${sessionRes.status} ${sessionRes.statusText}`,
              );
            }
          } catch (promptErr: any) {
            await appendLog(
              workspaceId,
              `[AI] Failed to send prompt to OpenCode: ${promptErr.message}`,
            );
            // Don't fail provisioning, just log the error
          }
        } else {
          await appendLog(
            workspaceId,
            `[AI] OpenCode server failed to start (will be available via docker exec)`,
          );
        }
      } catch (err: any) {
        await appendLog(
          workspaceId,
          `[AI] Failed to configure OpenCode: ${err.message}`,
        );
        // Don't fail the whole provisioning, just log the error
      }
    }

    // Clean up temp directory
    fs.rmSync(tempDir, { recursive: true });

    // Success!
    await appendLog(
      workspaceId,
      `[COMPLETE] Workspace provisioned successfully`,
    );
    await appendLog(workspaceId, `[INFO] Container: ${containerName}`);
    await appendLog(
      workspaceId,
      `[INFO] Connect with: docker exec -it ${containerName} bash`,
    );
    for (const server of mappedServers) {
      await appendLog(workspaceId, `[INFO] ${server.name}: ${server.url}`);
    }
    if (opencodeServerUrl) {
      await appendLog(workspaceId, `[INFO] OpenCode API: ${opencodeServerUrl}`);
    }

    // Update workspace with status, servers, and OpenCode URL
    await updateWorkspace(workspaceId, {
      status: "running",
      opencodePort: anthropicApiKey ? opencodeExternalPort : undefined,
      opencodeServerUrl: opencodeServerUrl ?? undefined,
      servers: JSON.stringify(mappedServers),
    });

    logger.info({ workspaceId }, "Workspace provisioned successfully");
  } catch (err: any) {
    logger.error({ workspaceId, error: err.message }, "Provisioning failed");
    await appendLog(workspaceId, `[FATAL] ${err.message}`);
    await updateWorkspace(workspaceId, {
      status: "failed",
      errorMessage: err.message,
    });
  }
}
