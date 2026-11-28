#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
APP_NAME="Vibeify"
VERSION="$(node -p "require('$ROOT_DIR/package.json').version")"
ELECTRON_VER="$(node -p "require('$ROOT_DIR/node_modules/electron/package.json').version")"

STAGE_DIR="$ROOT_DIR/.win-stage"
CACHE_DIR="$ROOT_DIR/.cache-win"
WIN_APP_DIR="$STAGE_DIR/${APP_NAME}-win-x64"
RES_APP_DIR="$WIN_APP_DIR/resources/app"
RELEASE_DIR="$ROOT_DIR/release"
FINAL_ZIP="$RELEASE_DIR/${APP_NAME}-${VERSION}-win-x64.zip"

ELECTRON_ZIP="$CACHE_DIR/electron-v${ELECTRON_VER}-win32-x64.zip"
YTDLP_EXE="$CACHE_DIR/yt-dlp.exe"

mkdir -p "$CACHE_DIR" "$RELEASE_DIR"

echo "[1/5] Building production frontend bundle..."
cd "$ROOT_DIR"
npm run build

echo "[2/5] Downloading Electron v${ELECTRON_VER} (win32-x64) & yt-dlp.exe if not cached..."
if [ ! -f "$ELECTRON_ZIP" ]; then
  curl -fL "https://github.com/electron/electron/releases/download/v${ELECTRON_VER}/electron-v${ELECTRON_VER}-win32-x64.zip" -o "$ELECTRON_ZIP"
fi
if [ ! -f "$YTDLP_EXE" ]; then
  curl -fL "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe" -o "$YTDLP_EXE"
fi

echo "[3/5] Assembling Windows x64 Vibeify.exe folder..."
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

echo "[4/5] Installing production server dependencies..."
npm --prefix "$RES_APP_DIR" install --omit=dev --no-audit --no-fund --silent

cat > "$RES_APP_DIR/.env" <<'EOF'
API_PORT=34157
SERVE_DIST=1
EOF

echo "[5/5] Creating Windows portable ZIP archive..."
rm -f "$FINAL_ZIP"
(cd "$STAGE_DIR" && zip -qr "$FINAL_ZIP" "${APP_NAME}-win-x64")
rm -rf "$STAGE_DIR"

echo "Built Windows bundle: $FINAL_ZIP"
ls -lh "$FINAL_ZIP"
