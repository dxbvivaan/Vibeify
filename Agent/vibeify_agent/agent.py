"""Google ADK agent that manages the Vibeify song library through the MCP server.

The agent starts the MCP server (../MCP/server.py) as a subprocess and gets its
tools: list_songs, download_song and delete_song.
"""

import os
import sys
from pathlib import Path

from google.adk.agents import LlmAgent
from google.adk.tools.mcp_tool.mcp_toolset import McpToolset, StdioConnectionParams
from mcp import StdioServerParameters

REPO_ROOT = Path(__file__).resolve().parents[2]
MCP_SERVER = REPO_ROOT / "MCP" / "server.py"

mcp_toolset = McpToolset(
    connection_params=StdioConnectionParams(
        server_params=StdioServerParameters(
            command=sys.executable,
            args=[str(MCP_SERVER)],
            env={**os.environ, "VIBEIFY_API_URL": os.environ.get("VIBEIFY_API_URL", "http://127.0.0.1:3001")},
        ),
        timeout=30,
    ),
)

root_agent = LlmAgent(
    name="vibeify_agent",
    model=os.environ.get("VIBEIFY_AGENT_MODEL", "gemini-helium"),
    description="Manages the Vibeify local song library: lists, downloads and deletes songs.",
    instruction=(
        "You manage the user's local Vibeify song library using your tools.\n"
        "- To see what is downloaded, call list_songs. Use its query argument to filter by title or artist.\n"
        "- To add a song, call download_song with the song name and artist. If the result has "
        "alreadyInLibrary set to true, tell the user the song was already there.\n"
        "- To remove a song, first call list_songs to find its id, then call delete_song with that id. "
        "Confirm with the user before deleting unless they clearly asked for the deletion.\n"
        "- If a tool returns an error, explain it plainly and suggest the fix. For example, if the "
        "Vibeify API cannot be reached, ask the user to start it with 'node server/index.mjs'.\n"
        "- Keep answers short. Report song titles, artists and durations, not raw JSON."
    ),
    tools=[mcp_toolset],
)
