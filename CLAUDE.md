# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with the Fab codebase.

## 🚨 CRITICAL: Primary Instructions

**THE `.agents/` DIRECTORY CONTAINS THE COMPREHENSIVE DOCUMENTATION AND MUST BE FOLLOWED AT ALL TIMES.**

Before working on ANY task, you MUST:

1. Check [`.agents/README.md`](.agents/README.md) for the full system documentation
2. Understand the core concepts: Sandboxes, Sessions, Repositories
3. Follow the patterns established in the existing codebase

## What is Fab?

Fab is a multi-sandbox development environment heavily powered by AI agents (OpenCode in particular). It enables developers to:

- **Isolated Sandboxes** - Spin up multiple containers, each with independent Git state
- **AI Agent Integration** - Run OpenCode or similar agents within sandboxes
- **GitHub Workflows** - Create branches, commits, and pull requests
- **Preview Environments** - Run dev servers with databases and Redis, accessible via special URLs
- **Custom Configuration** - Control sandbox environment via `.fab/Dockerfile`

## Development Commands

```bash
# Development
pnpm dev              # Start API server
pnpm dev:workers      # Start background workers

# Database (Drizzle)
pnpm db:generate      # Generate migration from schema changes
pnpm db:push          # Push schema to dev database
pnpm db:migrate       # Run migrations
pnpm db:studio        # Open Drizzle Studio

# Testing
pnpm test             # Run all tests
pnpm test:watch       # Watch mode

# Type checking
pnpm typescript
pnpm typescript:watch
```

## Tech Stack

| Component | Technology |
|-----------|------------|
| API Server | Hono |
| Database | SQLite + Drizzle ORM |
| Queue | BullMQ + Redis/Valkey |
| Auth | Better Auth (GitHub OAuth) |
| Containers | AWS ECS Fargate + ECR |
| Validation | Zod |

## Project Structure

```
fab/
├── src/
│   ├── api/           # Hono API server
│   │   ├── routes/    # Route handlers
│   │   └── middleware/ # Auth middleware
│   ├── auth.ts        # Better Auth config
│   ├── db/
│   │   ├── schema/    # Drizzle schema
│   │   ├── factories/ # Test factories
│   │   └── migrations/ # Database migrations
│   ├── lib/           # Shared utilities
│   └── workers/       # BullMQ workers
```

## Coding Standards

### API Development

- Use Zod for request validation (`zValidator`)
- Return proper HTTP status codes
- Use `createLogger` for structured logging
- Always verify ownership before operations

### Database

- Use Drizzle ORM patterns
- Include `baseColumns` in all tables
- Write factories for new tables
- Run `pnpm db:generate` after schema changes

### Testing

- Integration tests with real database
- Never mock Drizzle
- Use factories for test data
- Co-locate tests (`*.test.ts` next to source)

## Key Concepts

### Sessions

Sessions represent AI-powered coding tasks:

```
pending → starting → running → completed/failed/cancelled
```

### Repositories

GitHub repos registered by developers, each can have:
- Custom `.fab/Dockerfile` for container configuration
- Pre-built container images in ECR

### GitHub Credentials

Stored per-user for:
- Cloning private repositories
- Creating branches and commits
- Opening pull requests

---

For complete documentation, see [`.agents/README.md`](.agents/README.md).
