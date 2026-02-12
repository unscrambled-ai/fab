/* eslint-disable no-console -- CLI tool requires console output for user feedback */
import { execSync } from "child_process";
import { existsSync, readFileSync } from "fs";
import { resolve } from "path";

import { Command } from "commander";

import type { AIModelId } from "../../db/schema/workspaces";
import { AI_MODELS, DEFAULT_AI_MODEL } from "../../db/schema/workspaces";
import { getApiKey } from "../config";

function resolveModelId(input: string): AIModelId | null {
  // Allow both full IDs and short aliases
  const lowerInput = input.toLowerCase();
  const model = AI_MODELS.find((m) => m.id === input || m.alias === lowerInput);
  return model?.id ?? null;
}

/**
 * Read prompt from stdin (for piping or heredoc)
 */
async function readStdin(): Promise<string> {
  const chunks: string[] = [];
  process.stdin.setEncoding("utf8");

  for await (const chunk of process.stdin) {
    chunks.push(chunk);
  }

  return chunks.join("").trim();
}

function getGitInfo(projectPath: string): {
  remoteUrl: string | null;
  branch: string;
} {
  try {
    const remoteUrl = execSync("git config --get remote.origin.url", {
      cwd: projectPath,
      encoding: "utf-8",
    }).trim();

    const branch = execSync("git rev-parse --abbrev-ref HEAD", {
      cwd: projectPath,
      encoding: "utf-8",
    }).trim();

    return { remoteUrl, branch };
  } catch {
    return { remoteUrl: null, branch: "main" };
  }
}

function convertToHttpsUrl(url: string): string {
  if (url.startsWith("git@")) {
    return url.replace(/^git@([^:]+):/, "https://$1/");
  }
  return url;
}

function getAuthHeaders(apiKey: string | undefined): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (apiKey) {
    headers["Authorization"] = `Bearer ${apiKey}`;
  }
  return headers;
}

interface Workspace {
  id: string;
  name: string;
  status: string;
  vmLogs: string | null;
  errorMessage: string | null;
}

async function createWorkspace(
  serverUrl: string,
  data: {
    name?: string;
    prompt: string;
    baseBranch: string;
    repoUrl?: string;
    provision?: boolean;
    model?: string;
  },
  apiKey: string | undefined,
): Promise<Workspace | null> {
  try {
    const response = await fetch(`${serverUrl}/api/workspaces`, {
      method: "POST",
      headers: getAuthHeaders(apiKey),
      body: JSON.stringify(data),
    });
    if (!response.ok) {
      const error = await response.text();
      console.error(`❌ Failed to create workspace: ${error}`);
      return null;
    }
    const result = await response.json();
    return result.workspace;
  } catch (err) {
    console.error(`❌ Could not connect to Fab server at ${serverUrl}`);
    return null;
  }
}

async function getWorkspace(
  serverUrl: string,
  workspaceId: string,
  apiKey: string | undefined,
): Promise<Workspace | null> {
  try {
    const response = await fetch(`${serverUrl}/api/workspaces/${workspaceId}`, {
      headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
    });
    if (!response.ok) return null;
    const result = await response.json();
    return result.workspace;
  } catch {
    return null;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export const createCommand = new Command("create")
  .description("Create a new workspace with a prompt")
  .argument("[prompt]", "The task prompt for the AI agent")
  .option("-f, --file <path>", "Read prompt from a file")
  .option("-p, --project <path>", "Path to the project root", process.cwd())
  .option(
    "-n, --name <name>",
    "Workspace name (auto-generated if not provided)",
  )
  .option("-b, --branch <branch>", "Git branch to use")
  .option(
    "-m, --model <model>",
    "AI model to use: opus (default), sonnet, or full model ID",
  )
  .option("-s, --server <url>", "Fab server URL", "http://localhost:3005")
  .option(
    "-k, --api-key <key>",
    "API key for authentication (or set FAB_API_KEY env var, or ~/.fab/api-key.txt)",
  )
  .option("--no-provision", "Create workspace without provisioning container")
  .option("-w, --wait", "Wait for provisioning to complete")
  .action(async (promptArg: string | undefined, options) => {
    // Determine prompt from: argument, file, or stdin
    let prompt: string;

    if (options.file) {
      // Read from file
      const filePath = resolve(options.file);
      if (!existsSync(filePath)) {
        console.error(`❌ File not found: ${filePath}`);
        process.exit(1);
      }
      prompt = readFileSync(filePath, "utf-8").trim();
    } else if (promptArg) {
      // Use argument
      prompt = promptArg;
    } else if (!process.stdin.isTTY) {
      // Read from stdin (piped input)
      prompt = await readStdin();
    } else {
      console.error("❌ No prompt provided. Use one of:");
      console.error("   fab create 'your prompt'");
      console.error("   fab create -f prompt.txt");
      console.error("   echo 'your prompt' | fab create");
      process.exit(1);
    }

    if (!prompt) {
      console.error("❌ Prompt cannot be empty");
      process.exit(1);
    }

    const projectPath = resolve(options.project);
    const apiKey = getApiKey(options.apiKey);

    // Get git info
    const gitInfo = getGitInfo(projectPath);
    const branch = options.branch || gitInfo.branch; // Use current git branch if no --branch option

    if (!gitInfo.remoteUrl) {
      console.error(
        "❌ No git remote found. This command must be run from a git repository.",
      );
      process.exit(1);
    }
    // Resolve model
    let model = DEFAULT_AI_MODEL;
    if (options.model) {
      const resolvedModel = resolveModelId(options.model);
      if (!resolvedModel) {
        console.error(`❌ Unknown model: ${options.model}`);
        console.error(
          `   Available models: ${AI_MODELS.map((m) => m.alias).join(", ")}`,
        );
        process.exit(1);
      }
      model = resolvedModel;
    }

    const repoUrl = convertToHttpsUrl(gitInfo.remoteUrl);

    // Get model display name
    const modelLabel = AI_MODELS.find((m) => m.id === model)?.alias ?? model;

    console.log("🚀 Creating Fab workspace...\n");
    console.log(`📦 Repository: ${repoUrl}`);
    console.log(`🌿 Branch: ${branch}`);
    console.log(`🤖 Model: ${modelLabel}`);
    if (options.name) {
      console.log(`📝 Name: ${options.name}`);
    }
    console.log(
      `🔧 Provision: ${options.provision !== false ? "yes" : "no"}\n`,
    );

    // Create workspace via API (name is generated server-side if not provided)
    const workspace = await createWorkspace(
      options.server,
      {
        name: options.name,
        prompt: prompt,
        baseBranch: branch,
        repoUrl: repoUrl,
        provision: options.provision !== false,
        model: model,
      },
      apiKey,
    );

    if (!workspace) {
      process.exit(1);
    }

    console.log(`✅ Workspace created: ${workspace.name} (${workspace.id})`);
    console.log(`\n🌐 View at: ${options.server}`);

    // Return immediately unless --wait flag is provided
    if (options.provision === false || !options.wait) {
      return;
    }

    // Poll for provisioning status (only if --wait flag is provided)
    console.log("\n⏳ Waiting for provisioning to complete...\n");

    let lastLogLength = 0;
    let lastStatus = workspace.status;

    while (true) {
      await sleep(2000);

      const updated = await getWorkspace(options.server, workspace.id, apiKey);
      if (!updated) {
        console.error("❌ Failed to fetch workspace status");
        process.exit(1);
      }

      // Print new log lines
      if (updated.vmLogs && updated.vmLogs.length > lastLogLength) {
        const newLogs = updated.vmLogs.substring(lastLogLength);
        process.stdout.write(newLogs);
        lastLogLength = updated.vmLogs.length;
      }

      // Check for status change
      if (updated.status !== lastStatus) {
        lastStatus = updated.status;

        if (updated.status === "running") {
          console.log("\n✅ Workspace is running!");
          break;
        }

        if (updated.status === "failed") {
          console.log("\n❌ Provisioning failed");
          if (updated.errorMessage) {
            console.log(`   Error: ${updated.errorMessage}`);
          }
          process.exit(1);
        }
      }
    }
  });
