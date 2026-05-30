# Development Workflow

This guide covers the complete development workflow for TaskPilot, including local setup, testing, code quality, and deployment.

## Prerequisites

| Tool | Version | Purpose |
|------|---------|---------|
| **Node.js** | 20+ | Runtime |
| **pnpm** | 9+ | Package manager |
| **Git** | 2.40+ | Version control |
| **Docker** | 24+ | Local Supabase (optional) |

## Quick Start

```bash
# Clone the repository
git clone https://gitlab.com/your-org/task-management.git
cd task-management

# Install dependencies
pnpm install

# Set up environment variables
cp apps/taskpilot/.env.example apps/taskpilot/.env.local
# Edit .env.local with your Supabase credentials

# Run database migrations
pnpm --filter taskpilot drizzle:push

# Start development server
pnpm --filter taskpilot dev
```

## Monorepo Structure

TaskPilot uses a pnpm workspace monorepo:

```
task-management/
├── apps/
│   ├── taskpilot/          # Main Next.js application
│   └── docs/               # VitePress documentation
├── packages/               # Shared packages (future)
├── pnpm-workspace.yaml     # Workspace configuration
├── package.json            # Root package.json
└── turbo.json              # Turborepo configuration
```

### Running Commands

```bash
# Run command in specific app
pnpm --filter taskpilot <command>
pnpm --filter docs <command>

# Run command in all apps
pnpm -r <command>

# Common shortcuts (defined in root package.json)
pnpm dev          # Start all dev servers
pnpm build        # Build all apps
pnpm test         # Run all tests
pnpm lint         # Lint all apps
```

## Environment Configuration

### Required Variables

```env
# Supabase Configuration
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key

# Database (for Drizzle migrations)
DATABASE_URL=postgresql://postgres:password@db.your-project.supabase.co:5432/postgres
```

### Optional Variables

```env
# Rate Limiting (Upstash Redis)
UPSTASH_REDIS_REST_URL=https://...
UPSTASH_REDIS_REST_TOKEN=...

# Error Monitoring (Sentry)
SENTRY_DSN=https://...
SENTRY_AUTH_TOKEN=...

# Analytics
NEXT_PUBLIC_POSTHOG_KEY=...
NEXT_PUBLIC_POSTHOG_HOST=...
```

## Database Management

### Drizzle Commands

```bash
# Generate migration from schema changes
pnpm --filter taskpilot drizzle:generate

# Push schema to database (development)
pnpm --filter taskpilot drizzle:push

# Open Drizzle Studio (database GUI)
pnpm --filter taskpilot drizzle:studio

# Apply RLS policies
pnpm --filter taskpilot db:rls

# Seed sample data
pnpm --filter taskpilot db:seed
```

### Migration Workflow

1. **Modify schema** in `src/db/schema.ts`
2. **Generate migration**: `pnpm drizzle:generate`
3. **Review migration** in `drizzle/` folder
4. **Apply migration**: `pnpm drizzle:push`
5. **Update RLS** if needed: `pnpm db:rls`

## Testing

### Test Stack

| Tool | Purpose |
|------|---------|
| **Vitest** | Test runner |
| **MSW** | API mocking |
| **Testing Library** | Component testing |

### Running Tests

```bash
# Run all tests
pnpm --filter taskpilot test

# Run tests in watch mode
pnpm --filter taskpilot test:watch

# Run tests with coverage
pnpm --filter taskpilot test:coverage

# Run specific test file
pnpm --filter taskpilot test src/tests/api/tasks.test.ts
```

### Test Structure

```
apps/taskpilot/tests/
├── api/                    # API route tests
│   ├── tasks.test.ts
│   ├── workspaces.test.ts
│   └── organizations.test.ts
├── lib/                    # Utility tests
│   └── auth.test.ts
├── mocks/                  # MSW handlers
│   ├── handlers.ts
│   └── server.ts
├── helpers/                # Test utilities
│   └── testUtils.ts
└── setup.ts                # Global test setup
```

### Writing Tests

```typescript
// tests/api/tasks.test.ts
import { describe, it, expect, beforeEach, vi } from "vitest";
import { GET, POST } from "@/app/api/tasks/route";
import { createMockRequest } from "../helpers/testUtils";

// Mock auth
vi.mock("@/lib/auth", () => ({
  getServerUser: vi.fn(() => ({ id: "user-123", email: "test@example.com" })),
  getUserContext: vi.fn(() => ({
    user: { id: "user-123" },
    activeWorkspace: { id: "ws-123", type: "personal" },
  })),
}));

describe("Tasks API", () => {
  describe("GET /api/tasks", () => {
    it("returns tasks for workspace", async () => {
      const req = createMockRequest("GET", "/api/tasks");
      const res = await GET(req);
      const data = await res.json();
      
      expect(res.status).toBe(200);
      expect(data.ok).toBe(true);
      expect(Array.isArray(data.tasks)).toBe(true);
    });
  });
  
  describe("POST /api/tasks", () => {
    it("creates a new task", async () => {
      const req = createMockRequest("POST", "/api/tasks", {
        title: "New Task",
        columnId: "col-123",
        boardId: "board-123",
      });
      const res = await POST(req);
      const data = await res.json();
      
      expect(res.status).toBe(201);
      expect(data.ok).toBe(true);
      expect(data.task.title).toBe("New Task");
    });
  });
});
```

## Code Quality

### Linting

ESLint 9 with flat config:

```bash
# Run linter
pnpm --filter taskpilot lint

# Fix auto-fixable issues
pnpm --filter taskpilot lint:fix
```

### Formatting

Prettier for consistent formatting:

```bash
# Check formatting
pnpm --filter taskpilot format:check

# Fix formatting
pnpm --filter taskpilot format
```

### TypeScript

Strict TypeScript configuration:

```bash
# Type check
pnpm --filter taskpilot typecheck
```

### Pre-commit Hooks

Husky runs checks before commits:

```bash
# Runs automatically on commit:
# - ESLint
# - Prettier
# - TypeScript check
# - Tests (affected files)
```

## Development Server

### Starting Development

```bash
# Start with Turbopack (faster)
pnpm --filter taskpilot dev

# Start without Turbopack
pnpm --filter taskpilot dev:webpack
```

### Hot Reload

- **React components**: Instant hot reload
- **API routes**: Auto-restart on save
- **CSS/Tailwind**: Instant update
- **Schema changes**: Requires migration

## Debugging

### VS Code Configuration

```json
// .vscode/launch.json
{
  "version": "0.2.0",
  "configurations": [
    {
      "name": "Next.js: debug server-side",
      "type": "node-terminal",
      "request": "launch",
      "command": "pnpm --filter taskpilot dev"
    },
    {
      "name": "Next.js: debug client-side",
      "type": "chrome",
      "request": "launch",
      "url": "http://localhost:3000"
    }
  ]
}
```

### Logging

```typescript
// Development logging
if (process.env.NODE_ENV === "development") {
  console.log("[DEBUG]", data);
}

// Structured logging for production
import { logger } from "@/lib/logger";
logger.info("Task created", { taskId, userId });
```

## Git Workflow

### Branch Naming

```
feature/TASK-123-add-task-comments
bugfix/TASK-456-fix-drag-drop
hotfix/critical-auth-issue
chore/update-dependencies
```

### Commit Messages

Follow Conventional Commits:

```
feat(tasks): add task comments feature
fix(auth): resolve session refresh issue
docs(api): update endpoint documentation
chore(deps): update dependencies
test(tasks): add unit tests for task service
```

### Pull Request Process

1. Create feature branch from `main`
2. Make changes with atomic commits
3. Run tests locally: `pnpm test`
4. Push and create PR
5. Wait for CI checks
6. Request review
7. Squash and merge

## CI/CD Pipeline

### GitHub Actions / GitLab CI

```yaml
# .github/workflows/ci.yml
name: CI

on:
  push:
    branches: [main]
  pull_request:
    branches: [main]

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v2
      - uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: pnpm
      - run: pnpm install
      - run: pnpm lint
      - run: pnpm typecheck
      - run: pnpm test
      - run: pnpm build
```

### Deployment

| Environment | Trigger | URL |
|-------------|---------|-----|
| **Preview** | PR created | `pr-123.taskpilot.dev` |
| **Staging** | Push to `main` | `staging.taskpilot.dev` |
| **Production** | Manual/Tag | `taskpilot.dev` |

## Troubleshooting

### Common Issues

**Database connection fails**
```bash
# Check DATABASE_URL format
# Ensure Supabase project is running
# Verify IP allowlist in Supabase dashboard
```

**Auth not working**
```bash
# Verify SUPABASE_URL and ANON_KEY
# Check OAuth redirect URLs in Supabase
# Clear cookies and try again
```

**Tests failing**
```bash
# Clear test cache
pnpm --filter taskpilot test --clearCache

# Run single test for debugging
pnpm --filter taskpilot test --run tests/api/tasks.test.ts
```

**Build errors**
```bash
# Clear Next.js cache
rm -rf apps/taskpilot/.next

# Reinstall dependencies
pnpm install --force
```

## Related Documentation

- [Architecture](/technical/architecture) - System overview
- [Database](/technical/database) - Schema and migrations
- [API Reference](/technical/api) - Endpoint details

