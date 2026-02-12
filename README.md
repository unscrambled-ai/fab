# Fab

Fab is an AI-powered development workspace manager. It spins up isolated Docker containers — each with a cloned repository, running dev servers, and an AI coding agent ([OpenCode](https://opencode.ai)) — so you can delegate coding tasks and get back branches, commits, and pull requests.

## Why This Exists

I built Fab because I got tired of waiting for a vendor to ship this. All I wanted was:

- **Multiple simultaneous workspaces** on my own machine, isolated from each other with Docker
- **AI agents (OpenCode) running inside those containers**, doing the actual development work, with a choice of frontier models
- **Dev server access** — run multiple dev servers per workspace and reach them via unique URLs
- **Automatic commits and PRs** — when the agent finishes, it pushes a branch and opens a pull request
- **CI monitoring** — watch CI results and automatically prompt the agent to fix failures

I am entirely confident a vendor will build this properly and I will switch to them the moment that happens. I wish someone would hurry up! :-)

## Caveats

- I'm maintaining this for myself, but feel free to do whatever you like with it (MIT licensed).
- There are definitely security holes. I only run this on my own dev server with my own input. You should do the same.

## Prerequisites

- [Node.js](https://nodejs.org/) >= 22.17.0
- [pnpm](https://pnpm.io/) 9.15.4
- [Docker](https://www.docker.com/) (for running Redis and workspace containers)

## Quick Setup

### 1. Install dependencies

```bash
pnpm install
```

### 2. Start Redis

Redis is used by BullMQ for background job processing (workspace provisioning, etc.).

```bash
docker compose up -d
```

This starts a Redis 7 instance on port `6379`.

### 3. Configure environment

Copy the example env file and fill in the values:

```bash
cp .env.example .env
```

Then generate real secrets:

```bash
# Session secret (min 32 chars)
openssl rand -base64 32

# Encryption key for stored credentials (64-char hex string)
openssl rand -hex 32
```

Paste the generated values into your `.env` file:

```env
FAB_DATABASE_PATH=./data/fab.db
FAB_REDIS_URL=redis://localhost:6379
SESSION_SECRET=<your-session-secret>
FAB_ENCRYPTION_KEY=<your-encryption-key>
```

### 4. Set up the database

Push the Drizzle schema to create the SQLite database:

```bash
pnpm db:push
```

### 5. Start the dev server

```bash
pnpm dev
```

The app will be running at [http://localhost:3005](http://localhost:3005).

### 6. Start the background workers

In a separate terminal:

```bash
pnpm dev:workers
```

Workers handle workspace provisioning, container management, and other background tasks.

## Development Commands

| Command | Description |
|---------|-------------|
| `pnpm dev` | Start the Next.js dev server (port 3005) |
| `pnpm dev:workers` | Start BullMQ background workers |
| `pnpm build` | Build the Next.js app for production |
| `pnpm build:workers` | Build workers for production |
| `pnpm build:cli` | Build the CLI tool |
| `pnpm test` | Run tests |
| `pnpm test:watch` | Run tests in watch mode |
| `pnpm typescript` | Type-check the project |
| `pnpm lint` | Run ESLint |
| `pnpm lint:fix` | Run ESLint with auto-fix |
| `pnpm prettier` | Format code with Prettier |

### Database Commands

| Command | Description |
|---------|-------------|
| `pnpm db:push` | Push schema changes to the database |
| `pnpm db:generate` | Generate a migration from schema changes |
| `pnpm db:migrate` | Run pending migrations |
| `pnpm db:studio` | Open Drizzle Studio (visual DB browser) |

## CLI

Fab includes a CLI for creating workspaces from your terminal:

```bash
# Simple prompt
pnpm fab create "Add dark mode toggle to settings"

# Multi-line prompt with heredoc
pnpm fab create <<EOF
Add a data export feature.

Requirements:
- Support CSV and JSON formats
- Add export button to settings
- Include unit tests
EOF

# Read prompt from file
pnpm fab create -f prompt.txt

# Create with a specific name
pnpm fab create "Fix login bug" --name fix-login-bug

# Wait for provisioning to complete
pnpm fab create "Update README" --wait
```

**API key configuration** (needed for CLI authentication):

```bash
# Option 1: CLI flag
pnpm fab create "task" --api-key YOUR_KEY

# Option 2: Environment variable
export FAB_API_KEY=your_key

# Option 3: Config file
echo "your_key" > ~/.fab/api-key.txt
chmod 600 ~/.fab/api-key.txt
```

## How It Works

1. **Create a workspace** — via the web UI or CLI, provide a coding task prompt
2. **Provisioning** — Fab clones the repository into an isolated Docker container, installs dependencies, and starts dev servers
3. **AI agent runs** — OpenCode picks up the task, reads the codebase, and starts coding
4. **Results** — The agent commits changes, pushes a branch, and can open a pull request

### Workspace Lifecycle

```
stopped → starting → running → completed
                  ↘ failed
```

### Configuring Your Repository

Every repository that Fab manages **must** have a `.fab/` directory at its root with at least a `Dockerfile`. This Dockerfile defines the container environment that workspaces run in — it should install all the system-level dependencies your project needs (databases, runtimes, tools, etc.).

Optionally, add a `config.yaml` to define init commands, dev servers, environment variables, and AI agent settings.

```
your-repo/
├── .fab/
│   ├── Dockerfile       # Required — defines the workspace container
│   ├── config.yaml      # Optional — init commands, servers, env vars
│   └── ...              # Any other files your Dockerfile needs (e.g. init scripts)
├── src/
└── ...
```

#### `.fab/Dockerfile`

This is a standard Dockerfile. It should set up everything the project needs to run — language runtimes, databases, package managers, system libraries, etc. The repo will be cloned into `/workspace` inside the container after it starts.

A minimal example:

```dockerfile
FROM ubuntu:22.04

ENV DEBIAN_FRONTEND=noninteractive

RUN apt-get update && apt-get install -y \
    git curl build-essential \
    && rm -rf /var/lib/apt/lists/*

# Install Node.js
RUN curl -fsSL https://deb.nodesource.com/setup_22.x | bash - && \
    apt-get install -y nodejs && rm -rf /var/lib/apt/lists/*

# Install pnpm
RUN npm install -g pnpm@9

# Install OpenCode for AI agent support
RUN npm install -g opencode-ai

# Create workspace directory
RUN mkdir -p /workspace

WORKDIR /workspace
CMD ["tail", "-f", "/dev/null"]
```

For projects that need databases and other services running inside the container, the Dockerfile can be much more involved — installing PostgreSQL, Redis, OpenSearch, etc. and using an entrypoint script to start them all in the background.

#### `.fab/config.yaml`

Configures what happens after the repo is cloned:

```yaml
# Commands to run after cloning (install deps, migrate DB, seed data, etc.)
init:
  - pnpm install
  - pnpm drizzle-kit push --force
  - pnpm db:seed

# Dev servers to start (each gets a random external port mapped by Fab)
servers:
  dev:
    command: pnpm dev --hostname 0.0.0.0
    port: 3000
    description: Next.js development server
  storybook:
    command: pnpm storybook --host 0.0.0.0
    port: 6006
    description: Storybook component explorer

# Environment variables injected into the container
env:
  NODE_ENV: development
  REDIS_URL: redis://localhost:6379

# OpenCode AI agent configuration
ai:
  port: 4096
  model: anthropic/claude-sonnet-4-20250514
```

## Tech Stack

| Layer | Technology |
|-------|------------|
| Frontend | Next.js 15 (App Router), React 19, TanStack Query |
| Database | SQLite + Drizzle ORM |
| Auth | Better Auth (GitHub OAuth) |
| Background Jobs | BullMQ + Redis |
| AI Agent | OpenCode (Anthropic) |
| Containers | Docker |
| Validation | Zod |
| Testing | Vitest |

## Project Structure

```
fab/
├── src/
│   ├── app/                     # Next.js App Router
│   │   ├── (dashboard)/         # Pages with sidebar layout
│   │   ├── api/                 # API routes
│   │   └── hooks/               # TanStack Query hooks
│   ├── cli/                     # CLI tool (fab create, fab build)
│   ├── db/
│   │   ├── schema/              # Drizzle schema definitions
│   │   └── factories/           # Test data factories
│   ├── lib/                     # Shared utilities
│   │   ├── provisioner.ts       # Container provisioning
│   │   ├── env.ts               # Environment validation
│   │   └── logger.ts            # Pino logger
│   ├── auth.ts                  # Better Auth config
│   └── workers/                 # BullMQ job processors
├── docker-compose.yml           # Redis for local dev
└── drizzle.config.ts            # Drizzle Kit config
```

## Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `FAB_DATABASE_PATH` | No | SQLite file path (default: `./data/fab.db`) |
| `FAB_REDIS_URL` | Yes | Redis connection URL |
| `SESSION_SECRET` | Yes | Auth session secret (min 32 chars) |
| `FAB_ENCRYPTION_KEY` | Yes | 64-char hex key for credential encryption |
| `GITHUB_PAT` | No | GitHub PAT for repository access |

## License

[MIT](LICENSE)
