# Installation & Setup Guide

This guide covers the complete setup process for running TaskPilot across local development, testing, and production environments.

## System Prerequisites

Before installing, ensure your environment meets the minimum version specifications:

- **Node.js**: `v22.22.1` or higher (LTS recommended)
- **Yarn**: `v4.17.1` (Yarn Berry via Corepack: `corepack enable && corepack prepare yarn@4.17.1 --activate`)
- **Docker**: Optional, for running local PostgreSQL / Supabase CLI
- **Git**: `v2.40+`

---

## Step-by-Step Installation

### 1. Clone the Repository

```bash
git clone https://gitlab.com/your-org/task-management.git
cd task-management
```

### 2. Install Monorepo Dependencies

TaskPilot uses Yarn 4 Berry workspaces:

```bash
yarn install
```

This installs and links packages across:
- `apps/taskpilot` (Next.js 16 core web application)
- `apps/tech-docs` (VitePress developer reference)
- `apps/app-docs` (VitePress customer & end-user help)

### 3. Environment Configuration

Copy the example environment template into the `apps/taskpilot` directory:

```bash
cp apps/taskpilot/.env.example apps/taskpilot/.env.local
```

Configure your environment variables:

```bash
# Set to true for rapid UI testing without external DB or auth
DEV_MODE=false

# Supabase Authentication & Storage
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key

# PostgreSQL Database (Direct connection for Drizzle ORM)
DATABASE_URL=postgresql://postgres:[password]@db.your-project.supabase.co:5432/postgres

# Google Drive BYOS (Optional)
GOOGLE_CLIENT_ID=your-google-client-id
GOOGLE_CLIENT_SECRET=your-google-client-secret

# Setu Identity Verification (Optional)
SETU_CLIENT_ID=your-setu-client-id
SETU_CLIENT_SECRET=your-setu-client-secret
SETU_PRODUCT_INSTANCE_ID=your-instance-id
```

### 4. Database Setup & Migrations

If running in connected mode (`DEV_MODE=false`), apply database migrations using Drizzle Kit:

```bash
# Push schema changes to the database
yarn workspace taskpilot drizzle:push

# Or run interactive database studio
yarn workspace taskpilot drizzle:studio
```

### 5. Running Development Servers

You can start any of the applications in the monorepo:

```bash
# Main Next.js application (http://localhost:3000)
yarn dev

# Developer technical documentation (http://localhost:5173)
yarn docs:dev
# or
yarn tech-docs:dev

# User-facing product help documentation
yarn app-docs:dev
```

### 6. Building for Production

```bash
# Build Next.js application
yarn build

# Build documentation sites
yarn docs:build
yarn app-docs:build
```

---

## Next Steps

- [Architecture Overview](/technical/architecture) — Explore the multi-layer application design
- [Database Schema](/technical/database) — Dive into table definitions and RLS policies
- [API Routes Reference](/guide/api-routes) — Review available endpoints and authentication
- [Testing Guide](/guide/testing) — Run unit and end-to-end test suites
