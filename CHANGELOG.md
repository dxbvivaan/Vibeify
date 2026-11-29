# Changelog

All notable changes and bug fixes to **Vibeify** are documented in this file.
Every new release bumps the version in `package.json` (`v1.0.0` → `v1.0.1`, etc.), updates this changelog, rebuilds desktop packages (`Vibeify-<version>.dmg`, `Vibeify-<version>-win-x64.zip`, `Vibeify-<version>-win-arm64.zip`), and pushes a matching git tag to GitHub.

## [v1.0.4] - 2026-11-29

### Fixed
- Fixed black `Error` screen on macOS desktop launch caused by a stale/deleted app backend holding port `34157` (`isServerReady` previously matched `<title>Error</title>` on HTTP 404). `server/index.mjs` `/api/health` now reports `app: "vibeify"` and `distReady`, and `electron/main.cjs` verifies HTTP 200 `<title>Vibeify</title>` and clears stale processes on port `34157` before starting.

## [v1.0.3] - 2026-11-29

### Added
- **Capacitor Android & iOS Mobile Support** (`capacitor.config.ts`, `android/`, `ios/`, `src/lib/apiConfig.ts`):
  - Decoupled all frontend `/api/*` requests via `apiUrl()` (`VITE_API_BASE_URL` env or `vibeify_api_base_url` localStorage fallback to localhost for Electron/desktop).
  - Configured Android (`AndroidManifest.xml`: `INTERNET`, `WAKE_LOCK`, `FOREGROUND_SERVICE_MEDIA_PLAYBACK`, `usesCleartextTraffic`) and iOS (`Info.plist`: `UIBackgroundModes` -> `audio`, `NSAppTransportSecurity` -> `NSAllowsArbitraryLoads`).
- **GitHub Actions Cloud Builds**:
  - Added `.github/workflows/build-android.yml` (`Vibeify-android.apk`) and `.github/workflows/build-ios.yml` (`Vibeify-ios-unsigned.ipa`) with artifact uploads and release attachment on `v*` tags.

## [v1.0.2] - 2026-11-29

### Added
- **Built-in 6-Band Equalizer & Presets** (`src/lib/equalizer.ts`, `src/components/EqualizerPopover.tsx`, `src/context/PlayerContext.tsx`, `src/components/PlayerBar.tsx`):
  - Interactive Liquid Glass Equalizer popover in `PlayerBar` with 6 frequency sliders (`60Hz`, `170Hz`, `400Hz`, `1kHz`, `3.5kHz`, `10kHz`, `-12dB` to `+12dB`) and `localStorage` persistence.
  - Presets: **Flat**, **Bass Boost**, **Vocal Clarity**, **Electronic**, **Acoustic**, **Late Night**, and **Custom**.
  - Lazy Web Audio `BiquadFilterNode` + `DynamicsCompressorNode` soft-limiter pipeline so EQ never clips when boosting bass and leaves native audio untouched when bypassed.

## [v1.0.1] - 2026-11-28

### Added
- Native **Windows ARM64** portable desktop build (`Vibeify-1.0.1-win-arm64.zip`) bundling Electron `win32-arm64` and `yt-dlp_arm64.exe` via `npm run build:win-arm64`.

### Changed
- Refactored `scripts/build-win.sh` to support `x64`, `arm64`, and `all` target builds from a single parameterized pipeline.

## [v1.0.0] - 2026-11-28

### Added
- Standalone Electron desktop builds for macOS (`Vibeify-1.0.0.dmg`) and Windows x64 (`Vibeify-1.0.0-win-x64.zip`).
- **Vibeify** branding, custom app icon (`public/vibeify-logo.jpg`), and Liquid Glass UI styling.
- **Top 50 Hit Songs** built-in playlist (`src/data/top50Hits.json`) with per-track HD album banners.
- Fast YouTube Music search (`GET /api/search`), public Spotify playlist import (`POST /api/import-public-playlist`), and per-track cover resolution (`POST /api/resolve-covers`).
- Background stream prefetching (`POST /api/prefetch`) and 512 KB RAM probe cache for faster playback startup.
- Offline IndexedDB storage for downloaded tracks and local audio imports (`MP3`, `WAV`, `M4A`, `OGG`, `FLAC`, `AAC`).

### Fixed
- Fixed offline playback stalling at `0:00` by unlocking `AudioContext` synchronously on user click, validating blob MIME types, and guarding offline stream requests.
- Fixed "tick tick tick" audio crackling by removing mid-stream HTTP/RAM buffer splicing, bypassing Web Audio `createMediaElementSource` resampling, and stabilizing `WaveformScrubber` animation frames.
- Fixed `.app` port collision with the dev server by dedicating port `34157` (`SERVE_DIST=1`) to packaged desktop builds.
