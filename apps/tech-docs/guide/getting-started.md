# Getting Started

This guide will help you set up TaskPilot for local development.

## Prerequisites

Before you begin, ensure you have the following installed:

- **Node.js** 22.22.1 or higher (LTS)
- **Yarn** 4.x (Yarn Berry: `corepack enable && corepack prepare yarn@4.17.1 --activate`)
- **Git**

## Installation

### 1. Clone the Repository

```bash
git clone https://gitlab.com/your-org/task-management.git
cd task-management
```

### 2. Install Dependencies

```bash
yarn install
```

This installs dependencies across all workspaces (`taskpilot`, `docs`/`tech-docs`, and `app-docs`).

### 3. Environment Setup

Copy the example environment file:

```bash
cp apps/taskpilot/.env.example apps/taskpilot/.env.local
```

### 4. Configure Environment Variables

Edit `apps/taskpilot/.env.local` with your settings:

```env
# Development Mode (uses in-memory repositories for rapid prototyping)
DEV_MODE=true

# Supabase (required for connected development or production)
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key

# PostgreSQL Database (Direct connection for Drizzle ORM)
DATABASE_URL=postgresql://user:password@host:port/database
```

### 5. Start Development Servers

```bash
# Start the main Next.js web application (http://localhost:3000)
yarn dev

# Start technical documentation (http://localhost:5173)
yarn docs:dev

# Start user-facing product documentation
yarn app-docs:dev
```

## Development Mode

For quick local development without external services, enable `DEV_MODE=true` in your `.env.local`. This will:

- Use in-memory repositories
- Bypass external database connections
- Provide immediate mock data for boards and tasks

## Next Steps

- [Installation Guide](/guide/installation) — Complete production and database configuration
- [Authentication](/features/authentication) — Configure auth providers and MFA
- [Architecture](/technical/architecture) — Explore the modular Next.js architecture
- [Database Schema](/technical/database) — Review schema tables and RLS policies
