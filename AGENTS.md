# Fab Agents Guide

This directory documents the preferred workflows for autonomous contributors working on the Fab multi-sandbox development environment.

## Getting Started

**THE `.agents/` DIRECTORY CONTAINS THE COMPREHENSIVE DOCUMENTATION AND MUST BE FOLLOWED AT ALL TIMES.**

1. Read [`.agents/README.md`](.agents/README.md) for the full system overview
2. Understand the core concepts: Sandboxes, Sessions, and Repositories
3. Follow the established patterns from the existing codebase

## Quick Reference

### What is Fab?

Fab is a multi-sandbox development environment powered by AI agents (OpenCode). It allows developers to:

- Spin up isolated containers with independent Git repositories
- Run AI agents that can code, commit, and create pull requests
- Access preview environments with dev servers, databases, and Redis
- Control container configuration via `.fab/Dockerfile`

### Key Files

| Path | Purpose |
|------|---------|
| `src/api/routes/sessions.ts` | Session management and SSE streaming |
| `src/api/routes/repos.ts` | Repository CRUD operations |
| `src/db/schema/` | Drizzle schema definitions |
| `src/db/factories/` | Test data factories |
| `src/workers/` | Background job processors |

### Additional Documentation

- [**Credentials Management**](.agents/credentials.md) - GitHub credential storage and injection

### Development Commands

```bash
pnpm dev           # Start API server
pnpm dev:workers   # Start background workers
pnpm db:generate   # Generate migrations
pnpm db:push       # Push schema to dev database
pnpm test          # Run tests
```

### Tech Stack

- **API**: Hono
- **Database**: SQLite + Drizzle ORM
- **Queue**: BullMQ + Redis/Valkey
- **Auth**: Better Auth (GitHub OAuth)
- **Containers**: AWS ECS Fargate + ECR

## Coding Standards

### API Development

- Use Zod for request validation (`zValidator`)
- Return proper HTTP status codes (201 for create, 404 for not found, etc.)
- Use the logger (`createLogger`) for structured logging
- Always verify ownership before operations (user owns repo, session, etc.)

### Database

- Use Drizzle ORM patterns (see existing schema files)
- Include `baseColumns` in all tables (id, createdAt, updatedAt)
- Write factories for all new tables
- Co-locate factory tests next to factory files

### Testing

- Integration tests with real database
- Never mock Drizzle
- Use factories for test data
- Co-locate tests (`*.test.ts` next to source)

## Need More Details?

See [`.agents/README.md`](.agents/README.md) for the complete documentation.
