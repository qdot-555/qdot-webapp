# Technical Documentation

Welcome to the TaskPilot technical documentation. This section provides comprehensive information about the architecture, implementation details, and development practices used in the TaskPilot application.

## Overview

TaskPilot is a modern, full-stack task management application built with cutting-edge technologies:

| Aspect | Technology |
|--------|------------|
| **Frontend** | Next.js 16, React 19, TypeScript 5.9 |
| **Backend** | Next.js API Routes, Supabase |
| **Database** | PostgreSQL via Supabase |
| **ORM** | Drizzle ORM |
| **Authentication** | Supabase Auth (Email/Password, OAuth) |
| **Styling** | Tailwind CSS 4, Radix UI |
| **State Management** | TanStack Query, Zustand |

## Documentation Sections

### [Architecture](/technical/architecture)
System architecture overview including:
- Layered architecture design
- Technology stack rationale
- Folder structure and code organization
- Development vs. production configurations

### [Database Design](/technical/database)
Complete database documentation covering:
- Entity-Relationship diagrams
- Table schemas with all fields
- Row-Level Security (RLS) policies
- Migration strategies and versioning
- Indexing and performance optimization

### [API Reference](/technical/api)
Comprehensive API documentation including:
- All REST endpoints with examples
- Request/response formats
- Authentication and authorization
- Error handling patterns
- Input validation with Zod

### [Security](/technical/security)
Security implementation details:
- Role-based access control (RBAC)
- Workspace isolation mechanisms
- Authentication flows
- Session management
- Data privacy measures

### [Development Guide](/technical/development)
Developer workflow documentation:
- Local environment setup
- Testing strategies and frameworks
- CI/CD and deployment
- Code quality standards
- Contributing guidelines

## Quick Links

| Need | Go To |
|------|-------|
| Understand the architecture | [Architecture Overview](/technical/architecture) |
| Work with the database | [Database Design](/technical/database) |
| Build an API endpoint | [API Reference](/technical/api) |
| Implement auth/permissions | [Security Guide](/technical/security) |
| Set up development | [Development Guide](/technical/development) |

## Related Documentation

- **[Features](/features/)** - User-facing feature documentation
- **[API Reference](/api/)** - Quick API reference for consumers
- **[Guide](/guide/)** - Getting started and tutorials

## Architecture at a Glance

```
┌─────────────────────────────────────────────────────────────┐
│                     Presentation Layer                       │
│        (Next.js App Router Pages & React Components)        │
├─────────────────────────────────────────────────────────────┤
│                       API Layer                              │
│              (Next.js API Routes - /api/*)                   │
├─────────────────────────────────────────────────────────────┤
│                     Domain Layer                             │
│            (Business Logic & Services)                       │
├─────────────────────────────────────────────────────────────┤
│                     Data Layer                               │
│           (Drizzle ORM & Repositories)                       │
├─────────────────────────────────────────────────────────────┤
│                   Infrastructure Layer                       │
│        (Supabase: Database, Auth, Storage)                  │
└─────────────────────────────────────────────────────────────┘
```

## Key Design Principles

1. **Server-First Rendering** - React Server Components for optimal performance
2. **Type Safety** - Full TypeScript coverage with strict mode
3. **Multi-Tenancy** - Workspace-based data isolation
4. **Security by Default** - RLS policies enforce access at database level
5. **Developer Experience** - Hot reload, dev mode, comprehensive tooling

