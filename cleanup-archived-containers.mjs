import { exec } from "child_process";
import { promisify } from "util";

import Database from "better-sqlite3";

const execAsync = promisify(exec);

const db = new Database(process.env.FAB_DATABASE_PATH || "./data/fab.db");
db.pragma("journal_mode = WAL");

async function cleanupArchivedWorkspaces() {
  console.log("Finding archived workspaces with running containers...\n");

  const archivedWorkspaces = db
    .prepare(
      `SELECT id, name, archived_at, status
       FROM workspaces 
       WHERE archived_at IS NOT NULL
       ORDER BY archived_at DESC`,
    )
    .all();

  console.log(`Found ${archivedWorkspaces.length} archived workspaces\n`);

  let cleaned = 0;
  let alreadyStopped = 0;
  let errors = 0;

  const updateStmt = db.prepare(
    `UPDATE workspaces SET status = 'stopped', stopped_at = ? WHERE id = ?`,
  );

  for (const workspace of archivedWorkspaces) {
    const containerName = `fab-${workspace.id}`;

    try {
      const { stdout: inspectOut } = await execAsync(
        `docker inspect --format='{{.State.Running}}' ${containerName} 2>/dev/null || echo "not-found"`,
      );

      const containerState = inspectOut.trim();

      if (containerState === "not-found") {
        if (workspace.status !== "stopped") {
          updateStmt.run(Date.now(), workspace.id);
          console.log(
            `> Updated status for ${workspace.name} (container already gone)`,
          );
          alreadyStopped++;
        }
        continue;
      }

      if (containerState === "false") {
        await execAsync(`docker rm ${containerName} 2>/dev/null || true`);

        if (workspace.status !== "stopped") {
          updateStmt.run(Date.now(), workspace.id);
        }
        console.log(
          `> Removed stopped container for ${workspace.name}`,
        );
        cleaned++;
        continue;
      }

      if (containerState === "true") {
        console.log(`Stopping ${workspace.name} (${containerName})...`);

        await execAsync(`docker stop ${containerName}`, {
          timeout: 30000,
        });
        await execAsync(`docker rm ${containerName}`);

        updateStmt.run(Date.now(), workspace.id);
        console.log(
          `> Stopped and removed container for ${workspace.name}`,
        );
        cleaned++;
      }
    } catch (error) {
      console.error(`x Error cleaning ${workspace.name}: ${error.message}`);
      errors++;
    }
  }

  db.close();

  console.log(`\nSummary:`);
  console.log(`   Cleaned: ${cleaned}`);
  console.log(`   Already stopped: ${alreadyStopped}`);
  console.log(`   Errors: ${errors}`);
  console.log(`\nCleanup complete!`);
}

cleanupArchivedWorkspaces().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});
