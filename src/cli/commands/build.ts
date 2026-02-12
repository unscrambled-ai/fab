/* eslint-disable no-console -- CLI tool requires console output for user feedback */
import { execSync } from "child_process";
import { existsSync } from "fs";
import { resolve } from "path";

import { Command } from "commander";

export const buildCommand = new Command("build")
  .description("Build the Docker image from .fab/Dockerfile")
  .option("-p, --project <path>", "Path to the project root", process.cwd())
  .option("-t, --tag <tag>", "Docker image tag", "fab-workspace")
  .option("--no-cache", "Build without using cache")
  .action(async (options) => {
    const projectPath = resolve(options.project);
    const fabDir = resolve(projectPath, ".fab");
    const dockerfilePath = resolve(fabDir, "Dockerfile");

    console.log("🐳 Building Fab Docker image...\n");

    // Check for .fab directory
    if (!existsSync(fabDir)) {
      console.error(
        "❌ No .fab directory found. Please create one with a Dockerfile.",
      );
      process.exit(1);
    }

    // Check for Dockerfile
    if (!existsSync(dockerfilePath)) {
      console.error("❌ No Dockerfile found in .fab directory.");
      process.exit(1);
    }

    console.log(`📁 Project: ${projectPath}`);
    console.log(`📄 Dockerfile: ${dockerfilePath}`);
    console.log(`🏷️  Tag: ${options.tag}\n`);

    try {
      const cacheFlag = options.cache === false ? "--no-cache" : "";
      const command = `docker build ${cacheFlag} -t ${options.tag} -f ${dockerfilePath} ${projectPath}`;

      console.log(`Running: ${command}\n`);

      execSync(command, {
        stdio: "inherit",
        cwd: projectPath,
      });

      console.log(`\n✅ Docker image built successfully: ${options.tag}`);
      console.log(
        `\n💡 To run: docker run -it -v $(pwd):/workspace ${options.tag}`,
      );
    } catch {
      console.error("\n❌ Failed to build Docker image");
      process.exit(1);
    }
  });
