# PR Monitoring System

The PR monitoring system automatically watches pull requests created by Fab workspaces and feeds back CI failures and bot comments to the agent.

## How It Works

### 1. Agent Creates PR

When an OpenCode agent in a workspace creates a pull request, it should notify the Fab system by making a POST request:

```bash
curl -X POST http://localhost:3005/api/workspaces/{workspace-id}/notify-pr \
  -H "Content-Type: application/json" \
  -d '{"prUrl": "https://github.com/owner/repo/pull/123"}'
```

This is automatically included in the agent's instructions during provisioning.

### 2. Background Monitoring

Once a PR is registered:

1. **PR Monitor Scheduler** runs every 2 minutes and finds all running workspaces with PRs
2. **PR Monitor Worker** processes each workspace:
   - Fetches CI check status using `gh api`
   - Fetches new PR comments since last check
   - Filters for bot comments (bugbot, dependabot, etc.)
   - Builds feedback message if there are failures or relevant comments
   - Sends feedback to the OpenCode agent via the session API

### 3. Agent Receives Feedback

The agent receives a message like:

```markdown
## CI Failures Detected

The following CI checks have failed:
- **TypeScript Check**: failure ([details](https://github.com/...))
- **Unit Tests**: failure ([details](https://github.com/...))

Please investigate these failures and fix any issues. You may need to run the tests locally or check the CI logs for more details.

---

## New Bot Comments

### From @bugbot:
The following issues were found:
- Potential null pointer dereference in src/app.ts:42
- Missing error handling in src/lib/helpers.ts:15

Please review these comments and address any issues or suggestions.
```

The agent can then:
- Pull the latest code
- Run tests locally
- Fix issues
- Push new commits
- The monitoring continues automatically

## Architecture

### Database Schema

```typescript
// workspaces table
{
  prUrl: text | null,           // GitHub PR URL
  prNumber: integer | null,     // PR number for API calls
  lastCiStatus: text | null,    // 'pending', 'success', 'failure'
  lastCheckedAt: timestamp | null, // Last time we checked
}
```

### Components

| Component | File | Purpose |
|-----------|------|---------|
| Queue | `src/lib/queue.ts` | BullMQ queue setup with Redis |
| Worker | `src/workers/prMonitor.ts` | Processes PR monitoring jobs |
| Scheduler | `src/workers/prMonitorScheduler.ts` | Enqueues jobs every 2 minutes |
| API Endpoint | `src/app/api/workspaces/[id]/notify-pr/route.ts` | Receives PR notifications |
| Helper | `src/lib/sendToAgent.ts` | Sends messages to OpenCode agents |
| Helper | `src/lib/updateWorkspacePR.ts` | Updates workspace with PR info |

### Background Jobs

**Job Name:** `pr-monitor`

**Job Data:**
```typescript
{
  workspaceId: string
}
```

**Scheduling:**
- Runs every 2 minutes via scheduler
- Uses stable job ID to prevent duplicate jobs
- Only processes workspaces with `status = 'running'` and `prUrl != null`

**Concurrency:** 5 workspaces processed in parallel

## Configuration

### Environment Variables

```bash
# Redis connection for BullMQ
REDIS_HOST=localhost
REDIS_PORT=6379

# Fab API URL (for agent instructions)
FAB_API_URL=http://localhost:3005
```

### GitHub Token

The system requires a GitHub token with permissions to:
- Read PR information
- Read CI check status
- Read PR comments

The token is stored encrypted in the `credentials` table with type `github_token`.

## CI Status Detection

The worker fetches CI checks using:

```bash
gh api repos/{owner}/{repo}/pulls/{pr}/checks --jq '.check_runs[]'
```

**Failure Criteria:**
- `status = 'completed'`
- `conclusion` is one of: `failure`, `timed_out`, `action_required`

**Success Criteria:**
- All checks have `status = 'completed'`
- All checks have `conclusion` in: `success`, `skipped`, `neutral`

**Pending:**
- Any check has `status != 'completed'`

## Bot Comment Detection

The worker fetches comments using:

```bash
gh api repos/{owner}/{repo}/issues/{pr}/comments --jq '.[]'
```

**Bot Detection:**
- Username contains "bot" (case-insensitive)
- Username contains "dependabot"

Only comments created since `lastCheckedAt` are sent to the agent to avoid spam.

## Deployment

### Starting Workers

```bash
# Development
pnpm dev:workers

# Production
pnpm build
pnpm start:workers
```

### Database Migration

Apply the migration to add the new fields:

```bash
pnpm db:push
```

Or in production:

```bash
pnpm db:migrate
```

### Redis Requirement

Workers require a running Redis/Valkey instance:

```bash
# Local development
docker run -d -p 6379:6379 redis:latest

# Or use docker-compose
docker-compose up -d redis
```

## Monitoring

### Logs

All components use structured logging with Pino:

```bash
# Watch worker logs
pnpm dev:workers | pnpm pino-pretty

# Search for specific workspace
pnpm dev:workers | grep "workspaceId.*abc-123"
```

### Queue Dashboard

BullMQ supports UI dashboards like [bull-board](https://github.com/felixmosh/bull-board):

```typescript
// Example setup (not included by default)
import { createBullBoard } from '@bull-board/api';
import { BullMQAdapter } from '@bull-board/api/bullMQAdapter';
import { ExpressAdapter } from '@bull-board/express';

const serverAdapter = new ExpressAdapter();
createBullBoard({
  queues: [new BullMQAdapter(prMonitorQueue)],
  serverAdapter,
});
```

## Troubleshooting

### Worker Not Processing Jobs

1. Check Redis connection:
   ```bash
   redis-cli ping
   ```

2. Check worker logs for errors:
   ```bash
   pnpm dev:workers
   ```

3. Verify workspaces have PR information:
   ```sql
   SELECT id, name, pr_url, pr_number, last_ci_status 
   FROM workspaces 
   WHERE status = 'running' AND pr_url IS NOT NULL;
   ```

### Agent Not Receiving Feedback

1. Verify workspace has active session:
   ```sql
   SELECT id, name, active_session_id, opencode_server_url 
   FROM workspaces 
   WHERE id = 'workspace-id';
   ```

2. Test OpenCode API directly:
   ```bash
   curl -X POST http://localhost:{port}/session/{session-id}/prompt_async \
     -H "Content-Type: application/json" \
     -d '{"parts": [{"type": "text", "text": "Test message"}]}'
   ```

3. Check worker logs for send errors

### GitHub API Rate Limits

The system uses `gh` CLI which respects GitHub token rate limits:
- Authenticated: 5,000 requests/hour
- Per-resource: Varies by endpoint

If rate limited:
- Reduce polling frequency in scheduler
- Use conditional requests with ETags (future enhancement)
- Implement exponential backoff

## Future Enhancements

- [ ] Support for multiple PRs per workspace
- [ ] Conditional requests to GitHub API (ETags)
- [ ] Configurable polling frequency per workspace
- [ ] Webhook support for instant notifications
- [ ] Summary of all changes since last feedback
- [ ] Link to specific test failures in CI logs
- [ ] Support for other git platforms (GitLab, Bitbucket)
