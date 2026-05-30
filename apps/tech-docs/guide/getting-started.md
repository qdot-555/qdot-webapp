# Getting Started

This guide will help you set up TaskPilot for local development.

## Prerequisites

Before you begin, ensure you have the following installed:

- **Node.js** 18.0.0 or higher
- **Yarn** 1.22.x (Classic)
- **Git**

## Installation

### 1. Clone the Repository

```bash
git clone https://github.com/your-org/task-management.git
cd task-management
```

### 2. Install Dependencies

```bash
yarn install
```

This will install dependencies for all workspaces (taskpilot and docs).

### 3. Environment Setup

Copy the example environment file:

```bash
cp apps/taskpilot/.env.example apps/taskpilot/.env.local
```

### 4. Configure Environment Variables

Edit `apps/taskpilot/.env.local` with your settings:

```env
# Development Mode (uses in-memory database)
DEV_MODE=true

# Supabase (required for production)
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key

# Database
DATABASE_URL=postgresql://user:password@host:port/database
```

### 5. Start Development Server

```bash
# Start the main application
yarn dev

# Or start documentation
yarn docs:dev
```

## Development Mode

For quick local development without external services, enable `DEV_MODE=true` in your `.env.local`. This will:

- Use an in-memory database
- Skip authentication checks
- Provide demo data

## Next Steps

- [Installation Guide](/guide/installation) - Detailed setup for production
- [Authentication](/guide/authentication) - Configure auth providers
- [Architecture](/guide/architecture) - Understand the codebase

