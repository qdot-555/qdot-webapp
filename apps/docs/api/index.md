# API Reference

TaskPilot provides a REST API for managing workspaces, tasks, and organizations.

## Base URL

```
/api
```

## Authentication

All API endpoints require authentication via Supabase Auth. The session is managed automatically through cookies.

### Headers

```http
Cookie: sb-access-token=<token>; sb-refresh-token=<token>
```

## Workspace Context

Most endpoints require a workspace context, provided via:

- **Cookie**: `taskpilot_workspace=<workspace_id>`
- **Header**: `X-Workspace-Id: <workspace_id>`
- **Query Parameter**: `?workspace=<workspace_id>`

## Response Format

All API responses follow this format:

### Success Response

```json
{
  "ok": true,
  "data": { ... }
}
```

### Error Response

```json
{
  "ok": false,
  "error": "Error message"
}
```

## Available Endpoints

### Workspaces

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/workspaces` | List all workspaces |
| POST | `/api/workspaces` | Create a workspace |
| GET | `/api/workspaces/:id` | Get workspace details |
| PATCH | `/api/workspaces/:id` | Update workspace |
| DELETE | `/api/workspaces/:id` | Delete workspace |

### Tasks

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/tasks` | List tasks in workspace |
| POST | `/api/tasks` | Create a task |
| GET | `/api/tasks/:id` | Get task details |
| PATCH | `/api/tasks/:id` | Update task |
| DELETE | `/api/tasks/:id` | Delete task |

### Organizations

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/organizations` | List organizations |
| POST | `/api/organizations` | Create organization |
| GET | `/api/organizations/:id` | Get organization |
| PATCH | `/api/organizations/:id` | Update organization |
| DELETE | `/api/organizations/:id` | Delete organization |

## Rate Limiting

API requests are rate-limited to prevent abuse:

- **Authenticated users**: 100 requests per minute
- **Unauthenticated**: 10 requests per minute

---

See individual endpoint documentation for detailed request/response schemas.

