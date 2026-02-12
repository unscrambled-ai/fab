import Database from "better-sqlite3";

const db = new Database(process.env.FAB_DATABASE_PATH || "./data/fab.db");
db.pragma("journal_mode = WAL");

function backfillSessionIds() {
  console.log("Finding workspaces with OpenCode but no session ID...\n");

  const workspaces = db
    .prepare(
      `SELECT id, name, opencode_server_url
       FROM workspaces 
       WHERE status = 'running' 
         AND archived_at IS NULL 
         AND opencode_server_url IS NOT NULL
         AND active_session_id IS NULL
       ORDER BY name`,
    )
    .all();

  console.log(`Found ${workspaces.length} workspaces to check\n`);

  let updated = 0;
  let noSessions = 0;
  let errors = 0;

  const updateStmt = db.prepare(
    `UPDATE workspaces SET active_session_id = ? WHERE id = ?`,
  );

  for (const workspace of workspaces) {
    try {
      console.log(`Checking ${workspace.name}...`);

      const response = await fetch(
        `${workspace.opencode_server_url}/session`,
      );

      if (!response.ok) {
        console.log(`  x OpenCode not responding (${response.status})`);
        errors++;
        continue;
      }

      const sessions = await response.json();

      if (!Array.isArray(sessions)) {
        console.log(`  x Unexpected response format`);
        errors++;
        continue;
      }

      if (sessions.length === 0) {
        console.log(`  - No active sessions found`);
        noSessions++;
        continue;
      }

      const latestSession = sessions.sort(
        (a, b) =>
          new Date(b.createdAt || 0) - new Date(a.createdAt || 0),
      )[0];

      updateStmt.run(latestSession.id, workspace.id);
      console.log(`  > Updated with session: ${latestSession.id}`);
      updated++;
    } catch (error) {
      console.error(`  x Error: ${error.message}`);
      errors++;
    }
  }

  db.close();

  console.log(`\nSummary:`);
  console.log(`   Updated: ${updated}`);
  console.log(`   No sessions: ${noSessions}`);
  console.log(`   Errors: ${errors}`);
  console.log(`\nBackfill complete!`);
}

backfillSessionIds();
