# GitHub MCP Plugin (Antigravity)

This repository-scoped Antigravity plugin configures the `@modelcontextprotocol/server-github` MCP server for this workspace.

## Setup

1. Create a GitHub Personal Access Token (PAT) with the scopes you need (e.g., `repo` for private repositories, or fine-grained repository permissions).
2. Set `GITHUB_PERSONAL_ACCESS_TOKEN` in your Windows User/System environment variables (never commit the token into this file or repository):
   - PowerShell (User env var):
     ```powershell
     [Environment]::SetEnvironmentVariable("GITHUB_PERSONAL_ACCESS_TOKEN", "YOUR_PAT_TOKEN", "User")
     ```
3. Restart Antigravity so the updated environment variable is inherited by the MCP server process.
4. Manage or toggle the plugin in Antigravity under **Skills & Customizations** (or **Additional Options (...) > MCP Servers**).
