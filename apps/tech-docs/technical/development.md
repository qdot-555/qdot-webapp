# Development Workflow

This guide covers the complete development workflow for TaskPilot, including local setup, testing, code quality, and deployment.

## Prerequisites

| Tool | Version | Purpose |
|------|---------|---------|
| **Node.js** | 22.22.1+ | Runtime environment (as configured in engines) |
| **Yarn** | 4.17.1 | Monorepo package manager (Berry) |
| **Git** | 2.40+ | Version control |
| **Docker** | 24+ | Local Supabase / PostgreSQL (optional) |

## Quick Start

```bash
# Clone the repository
git clone https://gitlab.com/your-org/task-management.git
cd task-management

# Enable Yarn Berry if needed
corepack enable
corepack prepare yarn@4.17.1 --activate

# Install dependencies across all workspaces
yarn install

# Set up environment variables
cp apps/taskpilot/.env.example apps/taskpilot/.env.local
# Edit .env.local with your Supabase credentials or set DEV_MODE=true

# Run database migrations
yarn workspace taskpilot drizzle:push

# Start development server
yarn dev
```

## Monorepo Structure

TaskPilot uses a Yarn workspaces monorepo:

```
task-management/
├── apps/
│   ├── taskpilot/          # Main Next.js 16 web application
│   ├── tech-docs/          # VitePress developer technical docs
│   └── app-docs/           # VitePress end-user product documentation
├── packages/               # Shared packages (future)
├── .yarnrc.yml             # Yarn Berry configuration (node-modules linker)
├── yarn.lock               # Yarn Berry lockfile
└── package.json            # Root package.json
```

### Running Commands

```bash
# Start dev servers
yarn dev            # Start taskpilot (Next.js) on :3000
yarn docs:dev       # Start tech-docs (VitePress) on :5173
yarn app-docs:dev   # Start app-docs (VitePress) on :5174

# Production builds
yarn build          # Build taskpilot
yarn docs:build     # Build tech-docs
yarn app-docs:build # Build app-docs

# Testing & Quality
yarn test           # Run Vitest test suite
yarn lint           # Run ESLint across apps
yarn typecheck      # Run TypeScript typechecks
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
yarn workspace taskpilot drizzle:generate

# Push schema to database (development)
yarn workspace taskpilot drizzle:push

# Open Drizzle Studio (database GUI)
yarn workspace taskpilot drizzle:studio

# Apply RLS policies
yarn workspace taskpilot db:rls

# Seed sample data
yarn workspace taskpilot db:seed
```

### Migration Workflow

1. **Modify schema** in `src/db/schema.ts`
2. **Generate migration**: `yarn workspace taskpilot drizzle:generate`
3. **Review migration** in `drizzle/` folder
4. **Apply migration**: `yarn workspace taskpilot drizzle:push`
5. **Update RLS** if needed: `yarn workspace taskpilot db:rls`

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
yarn workspace taskpilot test

# Run tests in watch mode
yarn workspace taskpilot test:watch

# Run tests with coverage
yarn workspace taskpilot test:coverage

# Run specific test file
yarn workspace taskpilot test src/tests/api/tasks.test.ts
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
yarn workspace taskpilot lint

# Fix auto-fixable issues
yarn workspace taskpilot lint:fix
```

### Formatting

Prettier for consistent formatting:

```bash
# Check formatting
yarn workspace taskpilot format:check

# Fix formatting
yarn workspace taskpilot format
```

### TypeScript

Strict TypeScript configuration:

```bash
# Type check
yarn workspace taskpilot typecheck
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
yarn workspace taskpilot dev

# Start without Turbopack
yarn workspace taskpilot dev:webpack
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
      "command": "yarn workspace taskpilot dev"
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
3. Run tests locally: `yarn test`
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
      - uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: yarn
      - run: yarn install
      - run: yarn lint
      - run: yarn typecheck
      - run: yarn test
      - run: yarn build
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
yarn workspace taskpilot test --clearCache

# Run single test for debugging
yarn workspace taskpilot test --run tests/api/tasks.test.ts
```

**Build errors**
```bash
# Clear Next.js cache
rm -rf apps/taskpilot/.next

# Reinstall dependencies
yarn install --force
```

## Related Documentation

- [Architecture](/technical/architecture) - System overview
- [Database](/technical/database) - Schema and migrations
- [API Reference](/technical/api) - Endpoint details

