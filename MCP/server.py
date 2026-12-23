"""Vibeify MCP server: exposes the local song library API as MCP tools.

Tools:
  list_songs     - list downloaded songs (optional filter, paging)
  download_song  - download a song by name into the library
  delete_song    - delete a downloaded song by id

Configure the Vibeify API location with VIBEIFY_API_URL
(default http://127.0.0.1:3001).
"""

import os
from typing import Any

import httpx
from mcp.server.fastmcp import FastMCP

API_URL = os.environ.get("VIBEIFY_API_URL", "http://127.0.0.1:3001").rstrip("/")
LIBRARY_PATH = "/api/v1/library/songs"
TIMEOUT_SECONDS = 200  # downloads can take a while

mcp = FastMCP("vibeify")


def _error_from_response(resp: httpx.Response) -> str:
    try:
        err = resp.json().get("error", {})
        return f"Vibeify API error ({resp.status_code}, {err.get('code')}): {err.get('message')}"
    except ValueError:
        return f"Vibeify API error ({resp.status_code}): {resp.text[:300]}"


def _request(method: str, path: str, **kwargs: Any) -> httpx.Response:
    with httpx.Client(base_url=API_URL, timeout=TIMEOUT_SECONDS) as client:
        return client.request(method, path, **kwargs)


@mcp.tool()
def list_songs(query: str | None = None, limit: int = 50, offset: int = 0) -> dict:
    """List songs in the local Vibeify library.

    Args:
        query: Optional text to match against song title or artist.
        limit: Maximum songs to return, 1 to 200 (default 50).
        offset: Number of songs to skip, for paging (default 0).
    """
    params: dict[str, Any] = {"limit": limit, "offset": offset}
    if query:
        params["q"] = query
    try:
        resp = _request("GET", LIBRARY_PATH, params=params)
    except httpx.HTTPError as exc:
        return {"error": f"Could not reach Vibeify API at {API_URL}: {exc}"}
    if resp.status_code != 200:
        return {"error": _error_from_response(resp)}
    return resp.json()


@mcp.tool()
def download_song(query: str) -> dict:
    """Download a song into the local Vibeify library by name.

    Args:
        query: Song name, ideally including the artist, e.g. "Blinding Lights The Weeknd".
    """
    try:
        resp = _request("POST", LIBRARY_PATH, json={"query": query})
    except httpx.HTTPError as exc:
        return {"error": f"Could not reach Vibeify API at {API_URL}: {exc}"}
    if resp.status_code not in (200, 201):
        return {"error": _error_from_response(resp)}
    song = resp.json()
    song["alreadyInLibrary"] = resp.status_code == 200
    return song


@mcp.tool()
def delete_song(song_id: str) -> dict:
    """Delete a downloaded song from the local Vibeify library.

    Args:
        song_id: The song's id, as returned by list_songs or download_song (e.g. "song_...").
    """
    try:
        resp = _request("DELETE", f"{LIBRARY_PATH}/{song_id}")
    except httpx.HTTPError as exc:
        return {"error": f"Could not reach Vibeify API at {API_URL}: {exc}"}
    if resp.status_code == 204:
        return {"deleted": True, "id": song_id}
    return {"error": _error_from_response(resp)}


if __name__ == "__main__":
    mcp.run()  # stdio transport, for Claude Desktop and other MCP clients
