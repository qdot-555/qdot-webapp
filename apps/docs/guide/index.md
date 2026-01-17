# What is TaskPilot?

TaskPilot is a modern, multi-tenant task management platform designed for teams and individuals who need a powerful yet intuitive way to organize their work.

## Key Features

TaskPilot supports both personal and organization workspaces with comprehensive task management capabilities:

| Feature | Description | Learn More |
|---------|-------------|------------|
| 🏢 **Workspaces** | Personal and organization workspaces with data isolation | [Workspaces](/features/workspaces) |
| 🔐 **Authentication** | Email/password + OAuth (Google, Microsoft) | [Authentication](/features/authentication) |
| 📋 **Kanban Boards** | Drag-and-drop visual task management | [Kanban Boards](/features/kanban-boards) |
| ✅ **Task Management** | Create, edit, prioritize, and assign tasks | [Tasks](/features/tasks) |
| 👤 **Profiles** | User and company profile management | [Profiles](/features/profiles) |

For detailed information about each feature, see the **[Features](/features/)** section.

## Tech Stack

| Technology | Purpose |
|------------|---------|
| Next.js 16 | React framework with App Router |
| React 19 | UI library |
| TypeScript | Type safety |
| Tailwind CSS 4 | Styling |
| Supabase | Authentication & Database |
| Drizzle ORM | Database ORM |
| Zustand | State management |
| React Query | Server state management |

## Project Structure

```
task-management/
├── apps/
│   ├── taskpilot/          # Main Next.js application
│   │   ├── src/
│   │   │   ├── app/        # Next.js App Router pages
│   │   │   ├── components/ # React components
│   │   │   ├── lib/        # Utilities and hooks
│   │   │   ├── db/         # Database schema
│   │   │   └── data/       # Data access layer
│   │   ├── drizzle/        # Database migrations
│   │   └── tests/          # Test files
│   └── docs/               # This documentation (VitePress)
└── packages/               # Shared packages (future)
```

## Getting Started

Ready to start using TaskPilot? Head over to the [Getting Started](/guide/getting-started) guide.

