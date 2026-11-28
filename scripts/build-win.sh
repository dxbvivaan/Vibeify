#!/usr/bin/env bash
set -euo pipefail

TARGET="${1:-x64}"
ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
APP_NAME="Vibeify"
VERSION="$(node -p "require('$ROOT_DIR/package.json').version")"
ELECTRON_VER="$(node -p "require('$ROOT_DIR/node_modules/electron/package.json').version")"

CACHE_DIR="$ROOT_DIR/.cache-win"
RELEASE_DIR="$ROOT_DIR/release"
mkdir -p "$CACHE_DIR" "$RELEASE_DIR"

echo "[1/4] Building production frontend bundle..."
cd "$ROOT_DIR"
npm run build

build_arch() {
  local ARCH="$1"
  local YTDLP_ASSET="yt-dlp.exe"
  if [ "$ARCH" = "arm64" ]; then
    YTDLP_ASSET="yt-dlp_arm64.exe"
  fi

  local STAGE_DIR="$ROOT_DIR/.win-stage-${ARCH}"
  local WIN_APP_DIR="$STAGE_DIR/${APP_NAME}-win-${ARCH}"
  local RES_APP_DIR="$WIN_APP_DIR/resources/app"
  local FINAL_ZIP="$RELEASE_DIR/${APP_NAME}-${VERSION}-win-${ARCH}.zip"

  local ELECTRON_ZIP="$CACHE_DIR/electron-v${ELECTRON_VER}-win32-${ARCH}.zip"
  local YTDLP_EXE="$CACHE_DIR/${YTDLP_ASSET}"

  echo "[2/4] Downloading Electron v${ELECTRON_VER} (win32-${ARCH}) & ${YTDLP_ASSET} if not cached..."
  if [ ! -f "$ELECTRON_ZIP" ]; then
    curl -fL "https://github.com/electron/electron/releases/download/v${ELECTRON_VER}/electron-v${ELECTRON_VER}-win32-${ARCH}.zip" -o "$ELECTRON_ZIP"
  fi
  if [ ! -f "$YTDLP_EXE" ]; then
    curl -fL "https://github.com/yt-dlp/yt-dlp/releases/latest/download/${YTDLP_ASSET}" -o "$YTDLP_EXE"
  fi

  echo "[3/4] Assembling Windows ${ARCH} Vibeify.exe folder..."
  rm -rf "$STAGE_DIR"
  mkdir -p "$WIN_APP_DIR"
  unzip -q "$ELECTRON_ZIP" -d "$WIN_APP_DIR"
  mv "$WIN_APP_DIR/electron.exe" "$WIN_APP_DIR/${APP_NAME}.exe"
  rm -f "$WIN_APP_DIR/resources/default_app.asar"

  mkdir -p "$RES_APP_DIR/server/bin" "$RES_APP_DIR/electron"
  cp -R "$ROOT_DIR/dist" "$RES_APP_DIR/dist"
  cp "$ROOT_DIR/electron/main.cjs" "$RES_APP_DIR/electron/main.cjs"
  cp "$ROOT_DIR/server/index.mjs" "$RES_APP_DIR/server/index.mjs"
  cp "$YTDLP_EXE" "$RES_APP_DIR/server/bin/yt-dlp.exe"

  cat > "$RES_APP_DIR/package.json" <<'EOF'
{
  "name": "vibeify",
  "private": true,
  "version": "1.0.0",
  "type": "module",
  "main": "electron/main.cjs",
  "dependencies": {
    "cors": "^2.8.6",
    "dotenv": "^18.0.10",
    "express": "^5.3.0"
  }
}
EOF

  npm --prefix "$RES_APP_DIR" install --omit=dev --no-audit --no-fund --silent

  cat > "$RES_APP_DIR/.env" <<'EOF'
API_PORT=34157
SERVE_DIST=1
EOF

  echo "[4/4] Creating Windows ${ARCH} portable ZIP archive..."
  rm -f "$FINAL_ZIP"
  (cd "$STAGE_DIR" && zip -qr "$FINAL_ZIP" "${APP_NAME}-win-${ARCH}")
  rm -rf "$STAGE_DIR"

  echo "Built Windows ${ARCH} bundle: $FINAL_ZIP"
  ls -lh "$FINAL_ZIP"
}

if [ "$TARGET" = "all" ]; then
  build_arch "x64"
  build_arch "arm64"
else
  build_arch "$TARGET"
fi
