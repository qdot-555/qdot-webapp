# Cursor configuration

## MCP (Model Context Protocol)

### Supabase MCP

The Supabase MCP server is configured in `mcp.json`. It lets the AI assistant interact with your Supabase project (database, migrations, logs, etc.).

**After adding or changing MCP config:**

1. Restart Cursor (or reload the window) so it picks up the server.
2. On first use, Cursor will prompt you to sign in to Supabase in a browser and grant access to your organization/project.
3. Check **Settings → Cursor Settings → Tools & MCP** to confirm the server is connected.

**Optional: scope to one project**

To limit the MCP server to a single Supabase project, change the `supabase` entry in `mcp.json` to:

```json
"supabase": {
  "url": "https://mcp.supabase.com/mcp?project_ref=YOUR_PROJECT_REF"
}
```

Replace `YOUR_PROJECT_REF` with your project reference (e.g. from the Supabase dashboard URL or `SUPABASE_URL`). Scoping to a project also disables account-level tools.

**Optional: read-only mode**

To run all database queries in read-only mode, append `&read_only=true` to the URL.

**Security:** Prefer using a development project, not production. See [Supabase MCP docs](https://supabase.com/docs/guides/getting-started/mcp).
