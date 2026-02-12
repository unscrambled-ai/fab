# Fab - AI-Powered Development Workspaces

Fab is a multi-sandbox development environment powered by AI agents (OpenCode). It enables developers to spin up isolated development containers that run AI coding agents for automated tasks.

## Quick Start for AI Agents

To create a workspace with a task, use a heredoc for multi-line prompts:

```bash
pnpm fab create <<EOF
Your task description here.

This can span multiple lines and include:
- Bullet points
- Code references
- Detailed requirements

No files are created - the prompt is read from stdin.
EOF
```

The workspace will be created and begin provisioning. The CLI returns immediately with the workspace ID and URL.

## Tech Stack

| Component | Technology |
|-----------|------------|
| Frontend | Next.js 15 (App Router) |
| Data Fetching | TanStack Query |
| Database | SQLite + Drizzle ORM |
| Auth | Better Auth |
| Styling | CSS (globals.css) |
| Container Runtime | Docker (local) |
| AI Agent | OpenCode |

## Project Structure

```
fab/
├── src/
│   ├── app/                        # Next.js App Router
│   │   ├── (dashboard)/            # Route group with sidebar layout
│   │   │   ├── layout.tsx          # Shared sidebar layout
│   │   │   ├── page.tsx            # New session page (/)
│   │   │   └── workspace/[id]/
│   │   │       └── page.tsx        # Workspace detail page
│   │   ├── workspace/[id]/ai/
│   │   │   └── page.tsx            # Full-screen AI agent page
│   │   ├── settings/page.tsx       # Settings page
│   │   ├── sign-in/page.tsx        # Sign in page
│   │   ├── sign-up/page.tsx        # Sign up page
│   │   ├── api/                    # API routes
│   │   │   ├── auth/[...all]/      # Better Auth handlers
│   │   │   ├── workspaces/         # Workspace CRUD + actions
│   │   │   ├── credentials/        # User credentials (GitHub, Anthropic)
│   │   │   └── keys/               # API key management
│   │   ├── hooks/
│   │   │   └── useApi.ts           # TanStack Query hooks
│   │   ├── providers.tsx           # QueryClientProvider
│   │   ├── layout.tsx              # Root layout
│   │   └── globals.css             # Global styles
│   ├── cli/                        # CLI tool
│   │   ├── index.ts                # CLI entrypoint
│   │   ├── config.ts               # Config file handling (~/.fab/)
│   │   └── commands/
│   │       ├── create.ts           # Create workspace command
│   │       └── build.ts            # Build Docker image command
│   ├── db/
│   │   ├── client.ts               # Database client + exports
│   │   ├── schema/                 # Drizzle schema definitions
│   │   ├── factories/              # Test data factories
│   │   └── types/                  # Shared column types
│   ├── lib/
│   │   ├── provisioner.ts          # Container provisioning logic
│   │   ├── generateWorkspaceName.ts # AI-powered name generation
│   │   ├── apiKey.ts               # API key utilities
│   │   ├── auth-helpers.ts         # Auth utilities
│   │   ├── logger.ts               # Pino logger
│   │   └── env.ts                  # Environment validation
│   └── auth.ts                     # Better Auth configuration
├── drizzle.config.ts               # Drizzle Kit configuration
└── package.json
```

## Key Concepts

### Workspaces

A workspace is an isolated Docker container with:
- Cloned Git repository
- Running dev servers (configurable via `.fab/config.yaml`)
- OpenCode AI agent (if Anthropic key configured)
- Independent working state

**Workspace States:**
- `stopped` - Not provisioned
- `starting` - Container being provisioned
- `running` - Container running, ready for use
- `failed` - Provisioning failed

### Configuration

Repositories configure Fab via `.fab/config.yaml`:

```yaml
# .fab/config.yaml
init:
  - pnpm install
  - cd apps/app && pnpm drizzle-kit push --force

servers:
  - name: dev
    description: Development server
    command: cd apps/app && pnpm dev
    port: 3000
  - name: storybook
    description: Component library
    command: cd packages/photon && pnpm storybook
    port: 6006
```

### CLI

The `fab` CLI creates workspaces from the command line. Run from the monorepo root:

```bash
# Simple prompt
pnpm fab create "Add dark mode toggle to settings"

# Long/multi-line prompt using heredoc (recommended for agents)
pnpm fab create <<EOF
Add a new feature that allows users to export data.

Requirements:
- Support CSV and JSON formats
- Add export button to the settings page
- Include unit tests
EOF

# Read prompt from file
pnpm fab create -f prompt.txt

# Pipe prompt
echo "Fix the login bug" | pnpm fab create

# Create with specific name
pnpm fab create "Fix login bug" --name fix-login-bug

# Wait for provisioning to complete
pnpm fab create "Update README" --wait

# Show help
pnpm fab --help
```

**API Key Configuration:**
```bash
# Option 1: CLI flag
fab create "task" --api-key YOUR_KEY

# Option 2: Environment variable
export FAB_API_KEY=your_key

# Option 3: Config file (most convenient)
echo "your_key" > ~/.fab/api-key.txt
chmod 600 ~/.fab/api-key.txt
```

## Development Commands

```bash
# From monorepo root:
pnpm fab create "your prompt"   # Run CLI (builds first)

# From project root:
pnpm dev                        # Start dev server on port 3005
pnpm cli create "your prompt"   # Run CLI without building (uses tsx)

# Database operations
pnpm drizzle-kit push --force   # Push schema (dev)
pnpm drizzle-kit generate       # Generate migration
pnpm drizzle-kit studio         # Open Drizzle Studio

# Type checking
pnpm tsc --noEmit

# Build
pnpm build                      # Build Next.js app
pnpm build:cli                  # Build CLI only
```

## URL Routes

| Route | Description |
|-------|-------------|
| `/` | New session form |
| `/workspace/[id]` | Workspace detail view |
| `/workspace/[id]/ai` | Full-screen AI agent |
| `/settings` | User settings (credentials, API keys) |
| `/sign-in` | Sign in page |
| `/sign-up` | Sign up page |

## API Endpoints

### Workspaces
- `GET /api/workspaces` - List workspaces
- `POST /api/workspaces` - Create workspace (name auto-generated if not provided)
- `GET /api/workspaces/[id]` - Get workspace details
- `POST /api/workspaces/[id]/archive` - Archive workspace
- `POST /api/workspaces/[id]/unarchive` - Unarchive workspace
- `POST /api/workspaces/[id]/restart-servers` - Restart all servers
- `GET /api/workspaces/[id]/server-logs` - Get server logs
- `POST /api/workspaces/generate-name` - Generate workspace name from prompt

### Credentials
- `GET /api/credentials` - List user credentials
- `POST /api/credentials` - Save credential (github_token, anthropic_api_key)
- `DELETE /api/credentials/[type]` - Delete credential

### API Keys
- `GET /api/keys` - List API keys
- `POST /api/keys` - Create API key
- `DELETE /api/keys/[id]` - Revoke API key

## TanStack Query Hooks

All API interactions use hooks from `src/app/hooks/useApi.ts`:

```typescript
// Queries
useSession()              // Current user session
useWorkspaces()           // Active workspaces
useArchivedWorkspaces()   // Archived workspaces
useWorkspace(id, opts)    // Single workspace (with polling option)
useCredentials()          // User credentials
useApiKeys()              // API keys

// Mutations
useCreateWorkspace()      // Create workspace
useArchiveWorkspace()     // Archive workspace
useUnarchiveWorkspace()   // Unarchive workspace
useRestartServers()       // Restart servers
useSignOut()              // Sign out
useCreateApiKey()         // Create API key
useDeleteApiKey()         // Delete API key
useSaveCredential()       // Save credential
useDeleteCredential()     // Delete credential
```

## Adding New Features

### New API Endpoint

1. Create route in `src/app/api/[resource]/route.ts`
2. Add hook in `src/app/hooks/useApi.ts`
3. Use hook in component

### New Page

1. Create page in appropriate location:
   - With sidebar: `src/app/(dashboard)/[path]/page.tsx`
   - Full screen: `src/app/[path]/page.tsx`
2. Use hooks for data fetching

### Database Changes

1. Update schema in `src/db/schema/`
2. Run `pnpm drizzle-kit push --force` (dev)
3. For production: `pnpm drizzle-kit generate` then migrate

## Testing

```bash
pnpm test          # Run tests
pnpm test:watch    # Watch mode
```

Use factories for test data:
```typescript
import { workspaceFactory, userFactory } from "~/db/factories";

const user = await userFactory.create();
const workspace = await workspaceFactory.create({ userId: user.id });
```

## Provisioning Flow

1. User creates workspace (via web or CLI)
2. Server generates name using Claude Haiku (if no name provided)
3. Workspace record created with `status: "starting"`
4. `provisionWorkspace()` runs in background:
   - Clone repository
   - Build/use cached Docker image
   - Start container with servers
   - Inject credentials (GitHub token, Anthropic key)
   - Start OpenCode agent (if Anthropic key available)
5. Status updates to `running` when ready

## Environment Variables

| Variable | Description |
|----------|-------------|
| `FAB_DATABASE_PATH` | SQLite database file path (default: `./data/fab.db`) |
| `BETTER_AUTH_SECRET` | Auth session secret |
| `BETTER_AUTH_URL` | Auth callback URL |
| `GITHUB_CLIENT_ID` | GitHub OAuth client ID |
| `GITHUB_CLIENT_SECRET` | GitHub OAuth secret |
