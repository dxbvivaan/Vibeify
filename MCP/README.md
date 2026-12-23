# Vibeify MCP server

Exposes the Vibeify song library API as three MCP tools:

| Tool | Purpose | Arguments |
|---|---|---|
| `list_songs` | List downloaded songs | `query` (optional), `limit` (1–200, default 50), `offset` |
| `download_song` | Download a song by name | `query` (required) |
| `delete_song` | Delete a downloaded song | `song_id` (required) |

The Vibeify API server must be running (`node server/index.mjs`) on `http://127.0.0.1:3001`.
Set `VIBEIFY_API_URL` to use a different address.

## Setup (Windows PowerShell)

```powershell
cd C:\\path\\to\\vibeify-mcp
py -m venv .venv
.venv\\Scripts\\pip install -r requirements.txt
.venv\\Scripts\\python server.py
```

The last command waits for an MCP client over stdio, so it will look idle. Press Ctrl+C to stop.

## Connect to Claude Desktop

Add this to `%APPDATA%\\Claude\\claude_desktop_config.json` (replace the path), then restart Claude Desktop:

```json
{
  "mcpServers": {
    "vibeify": {
      "command": "C:\\\\path\\\\to\\\\vibeify-mcp\\\\.venv\\\\Scripts\\\\python.exe",
      "args": ["C:\\\\path\\\\to\\\\vibeify-mcp\\\\server.py"]
    }
  }
}
```
