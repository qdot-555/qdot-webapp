# TaskPilot - Task Management Application

A modern, JIRA-like task management web application built with Next.js 15, featuring Kanban boards with drag-and-drop functionality, real-time collaboration, and enterprise-grade authentication.

> 🎯 **New to this project?** Follow the [Quick Start Guide](#-quick-start-5-minutes) to get running in under 5 minutes!

> 🤖 **AI Coding Assistant?** Start with the [AI Agent Quick Reference](docs/AI_QUICK_REFERENCE.md) for development guidelines and patterns.

## 📋 Table of Contents

- [Quick Start (5 minutes)](#-quick-start-5-minutes)
- [Getting Started (Detailed)](#getting-started-detailed)
  - [Prerequisites](#prerequisites)
  - [Step 1: Install Node.js](#step-1-install-nodejs)
  - [Step 2: Clone the Repository](#step-2-clone-the-repository)
  - [Step 3: Install Dependencies](#step-3-install-dependencies)
  - [Step 4: Environment Setup](#step-4-environment-setup)
  - [Step 5: Run the Application](#step-5-run-the-application)
- [Environment Variables Reference](#environment-variables-reference)
- [Setting Up Supabase (Optional)](#setting-up-supabase-optional)
- [Setting Up Email (SMTP) for Invitations](#setting-up-email-smtp-for-invitations)
- [Available Scripts](#available-scripts)
- [Project Structure](#project-structure)
- [Troubleshooting](#troubleshooting)
- [Technical Documentation](#technical-documentation)
- [Learn More](#learn-more)
- [Deployment](#deployment)

---

## 🚀 Quick Start (5 minutes)

For developers who want to get started immediately with **development mode** (no database or external services needed):

```bash
# 1. Clone the repository
git clone <repository-url>
cd task-management

# 2. Install dependencies (this downloads all required packages)
npm install

# 3. Create environment file
# On Windows (PowerShell):
New-Item -Path .env.local -ItemType File
# On Mac/Linux:
touch .env.local

# 4. Add minimal configuration to .env.local (copy these 2 lines):
# DEV_MODE=true
# APP_NAME=TaskPilot

# 5. Start the development server
npm run dev

# 6. Open http://localhost:3000 in your browser
# 7. Login with any email/password (development mode accepts anything)
```

**That's it!** You should see the TaskPilot application running. 🎉

---

## Getting Started (Detailed)

This section provides step-by-step instructions with explanations for developers new to Next.js or web development.

### Prerequisites

Before you begin, you'll need:

| Software | Minimum Version | How to Check | Download Link |
|----------|-----------------|--------------|---------------|
| **Node.js** | 18.x | Run `node --version` | [nodejs.org](https://nodejs.org/) |
| **npm** | 9.x | Run `npm --version` | Comes with Node.js |
| **Git** | 2.x | Run `git --version` | [git-scm.com](https://git-scm.com/) |
| **Code Editor** | Any | - | [VS Code](https://code.visualstudio.com/) (recommended) |

### Step 1: Install Node.js

> **What is Node.js?** Node.js lets you run JavaScript on your computer (not just in a browser). It's required to run the development server.

1. Go to [nodejs.org](https://nodejs.org/)
2. Download the **LTS** (Long Term Support) version
3. Run the installer and follow the prompts
4. **Verify installation** by opening a terminal and running:

   ```bash
   node --version
   # Should show something like: v20.10.0

   npm --version
   # Should show something like: 10.2.3
   ```

### Step 2: Clone the Repository

> **What is cloning?** Cloning creates a copy of the project on your computer so you can work on it locally.

1. Open your terminal (Command Prompt, PowerShell, or Terminal)
2. Navigate to where you want to store the project:

   ```bash
   # Example: Go to your projects folder
   cd C:\Users\YourName\projects   # Windows
   cd ~/projects                    # Mac/Linux
   ```

3. Clone the repository:

   ```bash
   git clone <repository-url>
   ```

4. Enter the project folder:

   ```bash
   cd task-management
   ```

### Step 3: Install Dependencies

> **What are dependencies?** Dependencies are pre-built packages/libraries that the project uses. They're listed in `package.json` and downloaded to the `node_modules` folder.

Run the following command in the project root folder:

```bash
npm install
```

**What to expect:**
- This will take 1-3 minutes depending on your internet speed
- You'll see a progress bar and lots of text scrolling
- When complete, you'll see a `node_modules` folder in your project
- **Ignore** any `npm warn` messages (warnings are normal)

**If you see errors:**
- Make sure you're in the correct folder (`task-management`)
- Try running `npm install` again
- See [Troubleshooting](#troubleshooting) section

### Step 4: Environment Setup

> **What is an environment file?** The `.env.local` file contains configuration settings (like database passwords and API keys) that shouldn't be shared publicly. This file is ignored by Git for security.

#### Option A: Development Mode (Recommended for beginners)

Create a `.env.local` file in the project root with minimal settings:

**On Windows (PowerShell):**
```powershell
New-Item -Path .env.local -ItemType File
```

**On Mac/Linux:**
```bash
touch .env.local
```

Open `.env.local` in your code editor and paste:

```env
# ============================================
# MINIMAL DEVELOPMENT CONFIGURATION
# Copy and paste this entire block into .env.local
# ============================================

# App
NEXT_PUBLIC_APP_URL=http://localhost:3000
APP_NAME=TaskPilot

# Development mode - bypasses authentication
# Set to "true" for local development without database
DEV_MODE=true
```

**Save the file and you're ready to go!**

---

#### Option B: Full Configuration (With Supabase Database)

If you want to use the full application with database and authentication, use this complete template:

```env
# ============================================
# COMPLETE .env.local TEMPLATE
# Copy this entire block and replace placeholder values
# ============================================

# ===========================================
# APP CONFIGURATION
# ===========================================
NEXT_PUBLIC_APP_URL=http://localhost:3000
APP_NAME=TaskPilot

# ===========================================
# SUPABASE - SERVER SIDE (Required for database)
# Get these from: Supabase Dashboard > Project Settings > API
# ===========================================
SUPABASE_URL=https://your-project-id.supabase.co
SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.your-anon-key-here
SUPABASE_SERVICE_ROLE_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.your-service-role-key-here

# ===========================================
# SUPABASE - CLIENT SIDE (Exposed to browser)
# Same as server-side URL and anon key
# ===========================================
NEXT_PUBLIC_SUPABASE_URL=https://your-project-id.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.your-anon-key-here

# ===========================================
# DATABASE CONNECTION (Required for database)
# Get from: Supabase Dashboard > Project Settings > Database > Connection string
# Format: postgresql://postgres.[project-id]:[password]@[host]:[port]/postgres
# ===========================================
DATABASE_URL=postgresql://postgres.your-project-id:YourDatabasePassword@aws-0-region.pooler.supabase.com:6543/postgres?sslmode=require

# ===========================================
# UPSTASH REDIS (Optional - for rate limiting)
# Get from: Upstash Console > Redis Database > REST API
# Leave empty if not using rate limiting
# ===========================================
UPSTASH_REDIS_REST_URL=
UPSTASH_REDIS_REST_TOKEN=

# ===========================================
# SENTRY (Optional - for error monitoring)
# Get from: Sentry Dashboard > Project Settings > Client Keys (DSN)
# Leave empty if not using error monitoring
# ===========================================
SENTRY_DSN=
SENTRY_ENV=development

# ===========================================
# DEVELOPMENT BYPASSES
# ===========================================
# Set to "true" to bypass authentication (data still uses database if configured)
# Set to "false" for production-like behavior
DEV_MODE=true
```

> ⚠️ **Important Security Notes:**
> - Never commit `.env.local` to Git (it's already in `.gitignore`)
> - Never share your `SUPABASE_SERVICE_ROLE_KEY` - it has admin access
> - The `NEXT_PUBLIC_*` variables are exposed to the browser (this is intentional)

---

### Step 5: Run the Application

1. **Start the development server:**

   ```bash
   npm run dev
   ```

   > **What is a development server?** It runs your application locally and automatically refreshes when you make code changes.

   **What you should see:**
   ```
   ▲ Next.js 15.x.x (Turbopack)
   - Local:        http://localhost:3000
   - Environments: .env.local

   ✓ Starting...
   ✓ Ready in X.Xs
   ```

2. **Open your browser:**

   Go to: [http://localhost:3000](http://localhost:3000)

3. **Login to the application:**

   - If `DEV_MODE=true`: Enter **any email and password** (e.g., `test@test.com` / `password123`)
   - The app will let you in without real authentication
   - You'll be redirected to the Dashboard

4. **Explore the application:**

   - Click on "Open Demo Board" to see the Kanban board
   - Try dragging tasks between columns
   - Click "+ Add Task" to create new tasks

**🎉 Congratulations! You have TaskPilot running locally!**

---

## Environment Variables Reference

| Variable | Required | Description |
|----------|----------|-------------|
| `NEXT_PUBLIC_APP_URL` | Yes | Your app's URL (use `http://localhost:3000` for local dev) |
| `APP_NAME` | No | Application name displayed in the UI (default: "TaskPilot") |
| `DEV_MODE` | No | Set to `"true"` to bypass authentication |
| `SUPABASE_URL` | For DB | Your Supabase project URL |
| `SUPABASE_ANON_KEY` | For DB | Supabase anonymous/public key |
| `SUPABASE_SERVICE_ROLE_KEY` | For DB | Supabase service role key (keep secret!) |
| `NEXT_PUBLIC_SUPABASE_URL` | For Auth | Same as `SUPABASE_URL` (exposed to browser) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | For Auth | Same as `SUPABASE_ANON_KEY` (exposed to browser) |
| `DATABASE_URL` | For DB | PostgreSQL connection string |
| `UPSTASH_REDIS_REST_URL` | No | Upstash Redis URL for rate limiting |
| `UPSTASH_REDIS_REST_TOKEN` | No | Upstash Redis token |
| `SENTRY_DSN` | No | Sentry DSN for error monitoring |
| `SENTRY_ENV` | No | Sentry environment name |
| `SMTP_HOST` | For Email | SMTP server hostname (e.g., smtp.gmail.com) |
| `SMTP_PORT` | For Email | SMTP port (typically 587 for TLS, 465 for SSL) |
| `SMTP_USER` | For Email | SMTP authentication username |
| `SMTP_PASS` | For Email | SMTP authentication password |
| `SMTP_FROM_EMAIL` | For Email | Sender email address |
| `SMTP_FROM_NAME` | No | Sender display name (default: "TaskPilot") |
| `SMTP_SECURE` | No | Set to `"true"` for SSL (port 465) |

---

## Setting Up Supabase (Optional)

> **Skip this section** if you're only using development mode (`DEV_MODE=true`).

Supabase is a Backend-as-a-Service that provides our database and authentication. Here's how to set it up:

### Step 1: Create a Supabase Account

1. Go to [supabase.com](https://supabase.com/)
2. Click "Start your project" and sign up (you can use GitHub)
3. Create a new organization if prompted

### Step 2: Create a New Project

1. Click "New Project"
2. Fill in the details:
   - **Name:** `taskpilot` (or any name you prefer)
   - **Database Password:** Create a strong password and **save it somewhere safe**
   - **Region:** Choose the closest to your location
3. Click "Create new project"
4. Wait 1-2 minutes for the project to be created

### Step 3: Get Your API Credentials

1. In your project dashboard, click **Project Settings** (gear icon in sidebar)
2. Click **API** in the left menu
3. You'll see:
   - **Project URL** → Copy this to `SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_URL`
   - **anon public key** → Copy this to `SUPABASE_ANON_KEY` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - **service_role key** → Copy this to `SUPABASE_SERVICE_ROLE_KEY` (click "Reveal" first)

### Step 4: Get Your Database Connection String

1. In Project Settings, click **Database** in the left menu
2. Scroll down to **Connection string**
3. Select **URI** tab
4. Copy the connection string
5. Replace `[YOUR-PASSWORD]` with the database password you created in Step 2
6. Paste this into `DATABASE_URL` in your `.env.local`

### Step 5: Run Database Migrations

After configuring your environment variables:

```bash
# Push the database schema to Supabase
npm run drizzle:push

# Seed the database with demo data
npm run db:seed
```

### Step 6: Restart and Test

```bash
# Restart the development server
npm run dev
```

Now the app will use your Supabase database instead of in-memory storage!

---

## Setting Up Email (SMTP) for Invitations

> **Skip this section** if you're only using development mode. In development, invitation emails are logged to the console instead of being sent.

TaskPilot uses SMTP to send invitation emails when you invite team members to your organization. You can use any SMTP provider.

### Supported SMTP Providers

| Provider | SMTP Host | Port | Notes |
|----------|-----------|------|-------|
| **Gmail** | `smtp.gmail.com` | 587 | Requires [App Password](https://support.google.com/accounts/answer/185833) |
| **AWS SES** | `email-smtp.{region}.amazonaws.com` | 587 | Requires SES setup |
| **SendGrid** | `smtp.sendgrid.net` | 587 | Use API key as password |
| **Outlook/Office365** | `smtp.office365.com` | 587 | Use your account credentials |
| **Mailgun** | `smtp.mailgun.org` | 587 | Use SMTP credentials from dashboard |

### Configuration

Add these environment variables to your `.env.local`:

```env
# SMTP Configuration
SMTP_HOST=smtp.gmail.com          # Your SMTP server
SMTP_PORT=587                      # Usually 587 for TLS, 465 for SSL
SMTP_USER=your-email@gmail.com    # SMTP username
SMTP_PASS=your-app-password       # SMTP password (use App Password for Gmail)
SMTP_FROM_EMAIL=no-reply@yourdomain.com  # Sender email address
SMTP_FROM_NAME=TaskPilot          # Sender display name
SMTP_SECURE=false                 # Set to "true" for SSL (port 465)
```

### Gmail Setup (Step-by-Step)

1. **Enable 2-Factor Authentication** on your Google account
2. **Generate an App Password:**
   - Go to [Google Account Security](https://myaccount.google.com/security)
   - Under "Signing in to Google", click "App passwords"
   - Select "Mail" and "Other (Custom name)"
   - Name it "TaskPilot" and click "Generate"
   - Copy the 16-character password
3. **Configure environment variables:**
   ```env
   SMTP_HOST=smtp.gmail.com
   SMTP_PORT=587
   SMTP_USER=your-email@gmail.com
   SMTP_PASS=xxxx-xxxx-xxxx-xxxx  # Your App Password
   SMTP_FROM_EMAIL=your-email@gmail.com
   SMTP_FROM_NAME=TaskPilot
   SMTP_SECURE=false
   ```

### Testing Email Configuration

After configuring SMTP:
1. Restart your development server
2. Go to Settings → Team Members
3. Click "Invite Member" and send a test invitation
4. Check your email inbox for the invitation

> 💡 **Tip:** In development mode without SMTP configured, invitation emails are printed to the server console. You can copy the invitation link from there.

---

## Troubleshooting

### Common Issues and Solutions

#### ❌ `npm install` fails with permission errors

**Windows:**
- Run PowerShell as Administrator
- Or try: `npm install --force`

**Mac/Linux:**
```bash
sudo npm install
```

#### ❌ "Module not found" error when running `npm run dev`

The dependencies might not be installed properly:
```bash
# Delete node_modules and reinstall
rm -rf node_modules
npm install
```

**Windows:**
```powershell
Remove-Item -Recurse -Force node_modules
npm install
```

#### ❌ Port 3000 is already in use

Another application is using port 3000. Either:
1. Close the other application, or
2. Use a different port:
   ```bash
   npm run dev -- -p 3001
   ```
   Then open http://localhost:3001

#### ❌ "SUPABASE_URL is not defined" error

Your `.env.local` file might not be configured correctly:
1. Make sure the file is named exactly `.env.local` (not `.env.local.txt`)
2. Make sure it's in the project root folder (same level as `package.json`)
3. Restart the development server after changing `.env.local`

#### ❌ Database connection errors

1. Check that `DATABASE_URL` is correctly formatted
2. Verify you replaced `[YOUR-PASSWORD]` with your actual password
3. Make sure there are no extra spaces in the connection string

#### ❌ "Cannot find module" TypeScript errors

```bash
npm run typecheck
```

If there are errors, try:
```bash
# Clear TypeScript cache
rm -rf .next
npm run dev
```

### Getting Help

If you're stuck:
1. Check the [Technical Documentation](./docs/TECHNICAL_OVERVIEW.md)
2. Ask a senior team member
3. Search for the error message online

---

## Available Scripts

> **What are npm scripts?** These are shortcuts for common commands. You run them with `npm run <script-name>`.

### Daily Development Commands

| Command | What it Does | When to Use |
|---------|--------------|-------------|
| `npm run dev` | Starts the app on localhost:3000 | Every time you start working |
| `npm run lint` | Checks code for common mistakes | Before committing code |
| `npm run typecheck` | Checks TypeScript for errors | Before committing code |
| `npm run test` | Runs all tests once | Before committing code |
| `npm run test:watch` | Runs tests and re-runs on file changes | While writing tests |

### Build & Deployment Commands

| Command | What it Does | When to Use |
|---------|--------------|-------------|
| `npm run build` | Creates optimized production files | Before deploying |
| `npm run start` | Runs the production build | Testing production build locally |
| `npm run coverage` | Runs tests and shows coverage report | Checking test coverage |

### Database Commands

> ⚠️ These commands require `DATABASE_URL` to be configured in `.env.local`

| Command | What it Does | When to Use |
|---------|--------------|-------------|
| `npm run drizzle:generate` | Creates migration files from schema changes | After modifying `src/db/schema.ts` |
| `npm run drizzle:push` | Applies schema changes to database | After generating migrations |
| `npm run db:rls` | Sets up Row Level Security in Supabase | Initial database setup |
| `npm run db:seed` | Adds sample data to the database | After initial setup or to reset data |

---

## Project Structure

> **Where do I find things?** Here's a quick guide to the important folders:

```
task-management/
├── src/                  # 📁 Main source code (you'll work here most)
│   ├── app/              #    Pages and API endpoints (Next.js App Router)
│   │   ├── (auth)/       #    Login/authentication pages
│   │   ├── api/          #    Backend API routes
│   │   ├── board/        #    Kanban board pages
│   │   ├── dashboard/    #    Dashboard page
│   │   └── settings/     #    User settings pages
│   ├── components/       #    Reusable UI components
│   │   └── ui/           #    Base components (Button, Card, Dialog, etc.)
│   ├── data/             #    Database queries and data stores
│   ├── db/               #    Database schema definitions
│   ├── domain/           #    Business logic
│   └── lib/              #    Utility functions and configurations
├── tests/                # 🧪 Test files
├── scripts/              # 🔧 Database setup scripts
├── drizzle/              # 📊 Database migration files
├── public/               # 🖼️ Static assets (images, icons)
├── docs/                 # 📚 Documentation
├── .env.local            # 🔐 Your local environment variables (not in Git)
├── package.json          # 📦 Project dependencies and scripts
└── README.md             # 📖 This file!
```

### Key Files to Know

| File | Purpose |
|------|---------|
| `src/app/page.tsx` | Landing page |
| `src/app/layout.tsx` | Main layout wrapper |
| `src/db/schema.ts` | Database table definitions |
| `src/components/ui/` | All base UI components |
| `package.json` | Dependencies and npm scripts |

> 📖 For detailed architecture documentation, see [docs/TECHNICAL_OVERVIEW.md](./docs/TECHNICAL_OVERVIEW.md)

---

## Technical Documentation

📚 **[Complete Documentation Index](./docs/INDEX.md)** - Find all documentation organized by category and task

### Quick Links

#### For AI Coding Assistants
- **[AI_QUICK_REFERENCE.md](./docs/AI_QUICK_REFERENCE.md)** ⭐ **START HERE** - Quick reference card (2-min read)
- **[API Route Template](./src/app/api/_templates/route.template.ts)** - Copy-paste template for new endpoints
- **[Code Review Checklist](./docs/AI_CODE_REVIEW_CHECKLIST.md)** - Pre-submission checklist
- **[Centralized Types](./src/types/index.ts)** - All shared TypeScript types

#### For Human Developers
- **[TECHNICAL_OVERVIEW.md](./docs/TECHNICAL_OVERVIEW.md)** - Complete architecture overview
- **[MULTI_TENANCY_SPEC.md](./docs/MULTI_TENANCY_SPEC.md)** - Multi-tenancy architecture
- **[IMPLEMENTATION_SUMMARY.md](./docs/IMPLEMENTATION_SUMMARY.md)** - Recent improvements

#### All Documentation
See **[docs/INDEX.md](./docs/INDEX.md)** for the complete documentation index organized by category, task, and reading order.

---

## Learn More

### For Beginners - Start Here

If you're new to these technologies, learn them in this order:

1. **JavaScript/TypeScript Basics**
   - [JavaScript Guide](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide) - MDN's comprehensive guide
   - [TypeScript Handbook](https://www.typescriptlang.org/docs/handbook/) - Official TypeScript docs

2. **React Fundamentals**
   - [React Quick Start](https://react.dev/learn) - Official React tutorial (start here!)
   - [Thinking in React](https://react.dev/learn/thinking-in-react) - Core concepts

3. **Next.js**
   - [Next.js Learn Course](https://nextjs.org/learn) - Interactive tutorial (highly recommended!)
   - [Next.js Documentation](https://nextjs.org/docs) - Reference docs

### Project-Specific Technologies

| Technology | What it Does | Documentation |
|------------|--------------|---------------|
| **Next.js** | React framework (pages, routing, API) | [nextjs.org/docs](https://nextjs.org/docs) |
| **Tailwind CSS** | Styling with utility classes | [tailwindcss.com/docs](https://tailwindcss.com/docs) |
| **Supabase** | Database and authentication | [supabase.com/docs](https://supabase.com/docs) |
| **Drizzle ORM** | Database queries in TypeScript | [orm.drizzle.team](https://orm.drizzle.team/) |
| **dnd-kit** | Drag and drop functionality | [dndkit.com](https://dndkit.com/) |
| **React Hook Form** | Form handling | [react-hook-form.com](https://react-hook-form.com/) |
| **Zod** | Data validation | [zod.dev](https://zod.dev/) |

---

## Deployment

### Vercel (Recommended)

The easiest way to deploy this Next.js app is using the [Vercel Platform](https://vercel.com/new):

1. Push your code to a Git repository
2. Import the project to Vercel
3. Configure environment variables
4. Deploy

### Self-Hosted

For self-hosted deployments:

1. Build the application:
   ```bash
   npm run build
   ```

2. Start the production server:
   ```bash
   npm run start
   ```

Check out the [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

---

## Contributing

### Before You Start Coding

1. **Read the [Technical Overview](./docs/TECHNICAL_OVERVIEW.md)** to understand the architecture
2. **Run the linter** to ensure your code follows the project style:
   ```bash
   npm run lint
   ```
3. **Run type checking** to catch TypeScript errors:
   ```bash
   npm run typecheck
   ```
4. **Run tests** to make sure nothing is broken:
   ```bash
   npm run test
   ```

### Code Style

- This project uses **ESLint** and **Prettier** for code formatting
- Husky runs automatic checks before each commit
- Follow the existing patterns in the codebase

### Need Help?

- Check the [Technical Documentation](./docs/TECHNICAL_OVERVIEW.md)
- Look at similar code in the codebase for examples
- Ask a senior team member

---

## Quick Reference Card

```
┌─────────────────────────────────────────────────────────────┐
│                    QUICK REFERENCE                          │
├─────────────────────────────────────────────────────────────┤
│  Start development:     npm run dev                         │
│  Run tests:             npm run test                        │
│  Check for errors:      npm run lint && npm run typecheck   │
│  Build for production:  npm run build                       │
│                                                             │
│  App URL:               http://localhost:3000               │
│  Login (dev mode):      Any email/password works            │
├─────────────────────────────────────────────────────────────┤
│  📚 Full documentation: docs/TECHNICAL_OVERVIEW.md          │
└─────────────────────────────────────────────────────────────┘
```
