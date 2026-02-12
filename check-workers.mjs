#!/usr/bin/env node
import Database from "better-sqlite3";

const db = new Database(process.env.FAB_DATABASE_PATH || "./data/fab.db");
db.pragma("journal_mode = WAL");

try {
  console.log("Checking workspace PR status...\n");

  const rows = db
    .prepare(
      `SELECT 
        id,
        name,
        status,
        pr_url,
        pr_number,
        last_ci_status,
        last_checked_at,
        archived_at
      FROM workspaces
      WHERE status = 'running'
      ORDER BY created_at DESC
      LIMIT 10`,
    )
    .all();

  if (rows.length === 0) {
    console.log("No running workspaces found");
  } else {
    console.log(`Found ${rows.length} running workspace(s):\n`);

    rows.forEach((ws) => {
      console.log(`  ${ws.name}`);
      console.log(`   ID: ${ws.id}`);
      console.log(`   Status: ${ws.status}`);
      console.log(`   PR URL: ${ws.pr_url || "(none)"}`);
      console.log(`   PR Number: ${ws.pr_number || "(none)"}`);
      console.log(
        `   Last CI Status: ${ws.last_ci_status || "(never checked)"}`,
      );
      console.log(`   Last Checked: ${ws.last_checked_at || "(never)"}`);
      console.log(`   Archived: ${ws.archived_at ? "YES" : "NO"}`);
      console.log();
    });

    const withPRs = rows.filter(
      (ws) => ws.pr_url && ws.pr_number && !ws.archived_at,
    );
    console.log(`\nSummary:`);
    console.log(`   Running workspaces: ${rows.length}`);
    console.log(`   With PRs (should be monitored): ${withPRs.length}`);
    console.log(`   Without PRs: ${rows.length - withPRs.length}`);
  }
} catch (error) {
  console.error("Error:", error.message);
  process.exit(1);
} finally {
  db.close();
}
