#!/usr/bin/env node
import Database from "better-sqlite3";

const db = new Database(process.env.FAB_DATABASE_PATH || "./data/fab.db");
db.pragma("journal_mode = WAL");

try {
  console.log(
    "Testing PR detection for fix-pusher-in-lambdas-ml6um3ef8vd...\n",
  );

  const ws = db
    .prepare(
      `SELECT 
        w.id,
        w.name,
        w.base_branch,
        w.working_branch,
        w.repo_id,
        r.github_url as repo_url
      FROM workspaces w
      LEFT JOIN repos r ON w.repo_id = r.id
      WHERE w.name = 'fix-pusher-in-lambdas-ml6um3ef8vd'
      LIMIT 1`,
    )
    .get();

  if (!ws) {
    console.log("Workspace not found");
    process.exit(1);
  }

  console.log("Workspace Details:");
  console.log(`  Name: ${ws.name}`);
  console.log(`  Base Branch: ${ws.base_branch}`);
  console.log(`  Working Branch: ${ws.working_branch || "(none)"}`);
  console.log(`  Repo ID: ${ws.repo_id || "(none)"}`);
  console.log(`  Repo URL: ${ws.repo_url || "(none)"}`);
  console.log();

  const branch = ws.working_branch || ws.base_branch;

  if (!branch || branch === "main" || branch === "master") {
    console.log(
      "Workspace is on main/master branch - no PR check needed",
    );
    process.exit(0);
  }

  if (!ws.repo_url) {
    console.log("No repo URL - cannot check for PR");
    process.exit(1);
  }

  console.log(`Checking for PR on branch: ${branch}`);
  console.log(`   Repo: ${ws.repo_url}\n`);

  const cred = db
    .prepare(
      `SELECT encrypted_value 
       FROM credentials 
       WHERE user_id = (SELECT user_id FROM workspaces WHERE id = ?)
       AND type = 'github_token'
       LIMIT 1`,
    )
    .get(ws.id);

  if (!cred) {
    console.log("No GitHub token found for user");
    process.exit(1);
  }

  const match = ws.repo_url.match(/github\.com[/:]([^/]+)\/([^/.]+)/);
  if (!match) {
    console.log("Invalid GitHub URL format");
    process.exit(1);
  }

  const [, owner, repo] = match;
  console.log(`   Owner: ${owner}`);
  console.log(`   Repo: ${repo}`);
  console.log();

  const { execSync } = await import("child_process");

  try {
    const ghToken = cred.encrypted_value;
    const output = execSync(
      `gh pr list --repo ${owner}/${repo} --head ${branch} --state open --json number,url,title,state --limit 1`,
      {
        env: { ...process.env, GH_TOKEN: ghToken },
        encoding: "utf-8",
      },
    );

    const prs = JSON.parse(output.trim());

    if (!Array.isArray(prs) || prs.length === 0) {
      console.log("No open PR found for this branch");
      console.log(
        `\nTry manually:\n  gh pr list --repo ${owner}/${repo} --head ${branch}`,
      );
    } else {
      const pr = prs[0];
      console.log("Found PR!");
      console.log(`   Number: #${pr.number}`);
      console.log(`   Title: ${pr.title}`);
      console.log(`   URL: ${pr.url}`);
      console.log(`   State: ${pr.state}`);
    }
  } catch (error) {
    console.error("Error running gh CLI:", error.message);
    console.log("\nMake sure gh CLI is installed and authenticated");
  }
} catch (error) {
  console.error("Error:", error.message);
  process.exit(1);
} finally {
  db.close();
}
