# Features Overview

TaskPilot is a comprehensive task management platform designed for modern teams. This section covers all the major features available in the application.

## Core Features

### 🏢 [Workspaces & Multi-Tenancy](/features/workspaces)

TaskPilot supports a hybrid workspace model:
- **Personal Workspaces** - Individual task management for direct signups
- **Organization Workspaces** - Team collaboration with role-based access control
- **Workspace Switching** - Seamlessly switch between multiple workspaces

[Learn more about Workspaces →](/features/workspaces)

### 📊 [Organization Statistics](/features/organization-statistics)

At-a-glance organizational metrics in the WorkspaceSwitcher:
- **Member Count** - Total active members in the organization
- **Branch Count** - Departments, offices, and teams
- **Board Count** - Total boards for task management
- **Permission-Based** - Only visible to owners and admins

[Learn more about Organization Statistics →](/features/organization-statistics)

### 🔐 [Authentication](/features/authentication)

Secure, flexible authentication system:
- Email/password authentication
- OAuth providers (Google, Microsoft)
- Session management with Supabase Auth
- Role-based access control (Owner, Admin, Member, Viewer)

[Learn more about Authentication →](/features/authentication)

### 🤝 [Collaboration Between Organizations](/features/collaboration)

Work on tasks with partner organizations while each keeps its own workspace:
- **Partnership links** - Connect by name/code search or by email invitation
- **Collaboration subtasks** - Sharing creates a linked task; the original never changes
- **Partnership boards** - One shared board per direction, columns owned by the partnership
- **Chains** - Each organization sees only its direct neighbours

[Learn more about Collaboration →](/features/collaboration)

### 📋 [Kanban Boards](/features/kanban-boards)

Visual task management with drag-and-drop:
- Customizable columns and workflows
- Drag-and-drop task organization
- Color-coded column states
- Real-time updates

[Learn more about Kanban Boards →](/features/kanban-boards)

### ✅ [Task Management](/features/tasks)

Comprehensive task tracking:
- Create, edit, and delete tasks
- Priority levels (Low, Medium, High, Urgent)
- Due dates and assignees
- Move tasks between columns

[Learn more about Task Management →](/features/tasks)

### 👤 [User & Company Profiles](/features/profiles)

Profile management for individuals and organizations:
- Personal profile settings
- Company/organization profiles
- Avatar and display name customization
- Contact information management

[Learn more about Profiles →](/features/profiles)

## Feature Matrix

| Feature | Personal Workspace | Organization Workspace |
|---------|-------------------|----------------------|
| Kanban Boards | ✅ | ✅ |
| Task Management | ✅ | ✅ |
| User Profile | ✅ | ✅ |
| Company Profile | ❌ | ✅ |
| Team Members | ❌ | ✅ |
| Role-Based Access | N/A | ✅ |
| Invitations | ❌ | ✅ |
| Organization Statistics | N/A | ✅ (Owner/Admin only) |

## Technical Architecture

TaskPilot is built with a modern tech stack:

- **Frontend**: Next.js 15+ with React 19, TypeScript, Tailwind CSS
- **Backend**: Next.js API Routes with Drizzle ORM
- **Database**: PostgreSQL with Row-Level Security (RLS)
- **Authentication**: Supabase Auth
- **State Management**: Zustand + React Query

For detailed technical information, see:
- [Technical Overview](/guide/architecture) - System architecture
- [Database Schema](/guide/database-schema) - Data model
- [API Reference](/api/) - REST API documentation

## Cross-References

The feature documentation links to the detailed technical specifications in the TaskPilot app:

| Document | Description | Location |
|----------|-------------|----------|
| Technical Overview | Complete system architecture | `apps/taskpilot/docs/TECHNICAL_OVERVIEW.md` |
| Multi-Tenancy Spec | Workspace architecture details | `apps/taskpilot/docs/MULTI_TENANCY_SPEC.md` |
| AI Quick Reference | Development patterns | `apps/taskpilot/docs/AI_QUICK_REFERENCE.md` |
| AI Agent Guidelines | Coding standards | `apps/taskpilot/docs/AI_AGENT_GUIDELINES.md` |


