# Vibeify agent (Google ADK)

A Gemini-powered agent that manages the Vibeify song library. It starts the MCP
server in `../MCP` and uses its tools to list, download and delete songs.

## Setup (Windows PowerShell)

```powershell
cd C:\Users\v1vxx\Vibeify\Agent
py -m venv .venv
.venv\Scripts\pip install -r requirements.txt
copy .env.example .env
notepad .env        # paste your GOOGLE_API_KEY
```

The Vibeify API must be running first, in its own window:

```powershell
cd C:\Users\v1vxx\Vibeify
node server/index.mjs
```

## Run

From the `Agent` folder:

```powershell
.venv\Scripts\adk web
```

Open the URL it prints (usually http://127.0.0.1:8000), choose `vibeify_agent`, and try:

- "What songs do I have downloaded?"
- "Download Blinding Lights by The Weeknd"
- "Delete the Blinding Lights song"

`adk run vibeify_agent` gives the same agent in the terminal.

## Troubleshooting

- **Model errors about the API key:** check that `.env` contains a valid `GOOGLE_API_KEY`.
- **"could not reach Vibeify API":** start `node server/index.mjs` first.
- **Download fails with `yt-dlp` errors:** make sure `yt-dlp --version` works in a fresh PowerShell window.
