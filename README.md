# Vibeify

An ad-free, offline-capable music streaming and desktop player built with **React**, **TypeScript**, **Tailwind CSS v4**, **Node.js / Express**, **yt-dlp**, **IndexedDB**, and **Electron**.

## Official YouTube Channel

Subscribe to **Vibeify Official** for app updates, new releases, and step-by-step installation guides:
👉 **[Subscribe to Vibeify Official on YouTube](https://www.youtube.com/channel/UCMXk0R1BW7D0x4hLEKmK3pw?sub_confirmation=1)** (`@Vibeify-h4f`)

- **Promo & Overview:** https://youtu.be/xsQOlxDu8AY
- **macOS (`.dmg`) Install Guide:** https://youtu.be/Qv2AKy7BKfs
- **Windows (`.exe`) Install Guide:** https://youtu.be/C3OQPZD2G2o
- **Android (`.apk`) Install Guide:** https://youtu.be/jHSJEsARFMw
- **iOS (`.ipa`) Install Guide:** https://youtu.be/ltVChN_PyN8

---

## Features

- **No Login Required**: Works immediately out of the box with local playlists, Liked Songs, and offline vault.
- **Top 50 Hit Songs**: Pre-loaded with 50 current hit tracks, individual HD album artwork, album names, and durations.
- **Ad-Free On-Demand Streaming**: Streams tracks through the local Express + `yt-dlp` backend (`GET /api/stream`) with in-memory stream URL caching, background prefetching (`POST /api/prefetch`), and a 512 KB RAM probe cache for fast startup.
- **1-Click Offline Downloads**: Downloads audio tracks via `yt-dlp` (`POST /api/download`) without requiring `ffmpeg` (`m4a`/`webm` best-audio fallback) and stores audio blobs + decoded waveform peaks in browser **IndexedDB** (`spotify-replica-db`) for 100% offline playback.
- **Online Song Search & Public Playlist Import**:
  - Fast song search (`GET /api/search`) via YouTube Music (`WEB_REMIX`) with `yt-dlp` fallback and 544×544 square album art.
  - Import any public Spotify playlist URL (`POST /api/import-public-playlist`) with concurrent per-track artwork resolution (`POST /api/resolve-covers`).
- **Local Audio Imports**: Drag and drop local `MP3`, `WAV`, `M4A`, `OGG`, `FLAC`, or `AAC` files directly into IndexedDB.
- **Liquid Glass Dark UI**: Frosted glass panels, floating bottom player bar, interactive waveform scrubber, queue & recently played panel, shuffle, repeat, and keyboard shortcuts (`Space`, `M`, `Left`/`Right`, `/`).
- **Desktop Packaging**: Builds a standalone macOS `.app` / `.dmg` (`Vibeify-1.0.0.dmg`) and Windows x64 portable bundle (`Vibeify-1.0.0-win-x64.zip` with `Vibeify.exe`).

---

## Application Architecture

```text
┌──────────────────────────────────────────────────────────────────────┐
│                        Frontend (React 19 + Vite)                    │
│                                                                      │
│  Views: HomeView · SearchView · PlaylistView · LibraryManagerView    │
│  State: AuthContext (guest) · LibraryContext · PlayerContext         │
│  Storage: IndexedDB (audioBlobs, userTracks, userState) + Cache API  │
└───────────────────────────────┬──────────────────────────────────────┘
                                │ HTTP (/api/*)
                                ▼
┌──────────────────────────────────────────────────────────────────────┐
│                   Local Backend (Express 5 + Node.js)                │
│                         server/index.mjs                             │
│                                                                      │
│  • GET  /api/health                  -> Backend & yt-dlp status      │
│  • GET  /api/search?q=...            -> YouTube Music + yt-dlp search│
│  • GET  /api/stream?q=...            -> Range-aware audio proxy      │
│  • POST /api/prefetch                -> Background stream pre-warmer │
│  • POST /api/download                -> yt-dlp audio download        │
│  • POST /api/import-public-playlist  -> Public Spotify playlist parse│
│  • POST /api/resolve-covers          -> Per-track artwork lookup     │
│                                                                      │
│  Binaries: yt-dlp_macos (macOS) / yt-dlp.exe (Windows)               │
└──────────────────────────────────────────────────────────────────────┘
                                ▲
                                │ (Desktop Mode)
┌───────────────────────────────┴──────────────────────────────────────┐
│                  Electron Desktop Shell (electron/main.cjs)          │
│                                                                      │
│  Spawns server/index.mjs with SERVE_DIST=1 & API_PORT=34157          │
│  Loads http://127.0.0.1:34157 inside a dedicated native window       │
└──────────────────────────────────────────────────────────────────────┘
```

---

## Code Dependencies

### Runtime Dependencies (`package.json`)
| Package | Purpose |
|---|---|
| `react`, `react-dom` (`^19.3.1`) | UI rendering and component state |
| `lucide-react` (`^1.82.0`) | Vector icons across player, sidebar, and views |
| `express` (`^5.3.0`) | Local HTTP API server & static `dist/` host |
| `cors` (`^2.8.6`) | Localhost / `127.0.0.1` CORS middleware |
| `dotenv` (`^18.0.10`) | `.env` configuration loader |
| `concurrently` (`^10.0.7`) | Runs Vite frontend and Express backend together |

### Development & Build Dependencies
| Package | Purpose |
|---|---|
| `vite` (`^8.4.0`), `@vitejs/plugin-react` | Frontend bundler and dev server |
| `typescript` (`~7.0.2`), `@types/node`, `@types/react`, `@types/react-dom` | Type checking |
| `tailwindcss` (`^4.3.5`), `@tailwindcss/vite` | Styling and Liquid Glass utility classes |
| `oxlint` (`^1.94.0`) | Fast linting |
| `electron` | Standalone macOS & Windows desktop wrapper |

### External Binary
- **`yt-dlp`**: Used by `server/index.mjs` for audio stream extraction and downloads. Place `yt-dlp` / `yt-dlp-bundle/yt-dlp_macos` (macOS) or `yt-dlp.exe` (Windows) under `server/bin/`, or have `yt-dlp` available on your `PATH`.

---

## Prerequisites

- **Node.js** `v20+` (tested on `v22.21.0`) and **npm** `v10+`
- **`yt-dlp`** installed globally (`brew install yt-dlp` on macOS) or placed in `server/bin/`
- **For macOS `.dmg` / `.pkg` builds**: macOS with built-in `sips`, `iconutil`, `hdiutil`, `pkgbuild`, and `productbuild`
- **For Windows `.zip` builds**: `curl`, `unzip`, and `zip`

---

## Installation & Usage

### 1. Clone and Install Dependencies
```bash
git clone https://github.com/dxbvivaan/Vibeify.git
cd Vibeify
npm install
cp .env.example .env
```

### 2. Run in Development Mode (Web + API)
```bash
npm run dev
```
This starts both the Express API (`http://127.0.0.1:3001`) and Vite frontend (`http://127.0.0.1:5173`).

### 3. Typecheck, Lint & Production Build
```bash
npx tsc -b
npm run lint
npm run build
```

### 4. Build Desktop Packages
- **macOS `.dmg`** (outputs `release/Vibeify-<version>.dmg`):
  ```bash
  npm run build:dmg
  ```
  > **macOS Gatekeeper ("Vibeify" Not Opened)**: Because the macOS build is ad-hoc signed rather than notarized with a paid Apple Developer ID, click **Done** (do not move to Trash), open **System Settings → Privacy & Security**, scroll to **Security**, and click **Open Anyway** next to `"Vibeify" was blocked to protect your Mac`.
- **macOS `.pkg`** (outputs `release/Vibeify-<version>.pkg`):
  ```bash
  npm run build:pkg
  ```
- **Windows x64 Portable Bundle** (outputs `release/Vibeify-<version>-win-x64.zip` containing `Vibeify.exe` and `yt-dlp.exe`):
  ```bash
  npm run build:win
  ```
- **Windows ARM64 Portable Bundle** (outputs `release/Vibeify-<version>-win-arm64.zip` containing native ARM64 `Vibeify.exe` and `yt-dlp_arm64.exe`):
  ```bash
  npm run build:win-arm64
  ```
- **Android (`.apk`) & iOS (unsigned `.ipa`) via Capacitor + GitHub Actions**:
  - Native projects live in `android/` and `ios/` (`appId: com.dxbvivaan.vibeify`).
  - Set `VITE_API_BASE_URL` (or `localStorage.vibeify_api_base_url`) to your backend URL if streaming/downloading on mobile; local audio imports and IndexedDB offline playback work completely on-device.
  - Cloud builds run automatically via `.github/workflows/build-android.yml` and `.github/workflows/build-ios.yml`.

---

## Project Structure

```text
Vibeify/
├── electron/
│   └── main.cjs              # Electron main process & embedded backend launcher
├── public/
│   ├── audio/                # Built-in synthesized royalty-free catalog tracks
│   ├── covers/               # Track & playlist SVG cover art
│   └── vibeify-logo.jpg      # App icon & navbar brand logo
├── scripts/
│   ├── build-mac.sh          # macOS .app / .dmg / .pkg packager
│   ├── build-pkg.sh          # Wrapper for macOS .pkg build
│   ├── build-win.sh          # Windows x64 Electron + yt-dlp.exe packager
│   └── make-icon.mjs         # Fallback PNG icon generator
├── server/
│   └── index.mjs             # Express API, YouTube Music search, yt-dlp stream/download
├── src/
│   ├── components/           # TopBar, Sidebar, PlayerBar, TrackTable, QueuePanel, etc.
│   ├── context/              # AuthContext, LibraryContext, PlayerContext
│   ├── data/                 # Built-in catalog & Top 50 Hit Songs dataset
│   ├── lib/                  # IndexedDB storage & public playlist/search API helpers
│   ├── types/                # TypeScript interfaces
│   ├── utils/                # Formatting & image fallback helpers
│   ├── views/                # HomeView, SearchView, PlaylistView, LibraryManagerView
│   ├── App.tsx               # Main 3-pane Liquid Glass layout
│   └── index.css             # Tailwind v4 & Liquid Glass styles
├── .env.example
├── .gitignore
├── package.json
└── vite.config.ts
```
