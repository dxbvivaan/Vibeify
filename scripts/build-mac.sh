#!/usr/bin/env bash
set -euo pipefail

MODE="${1:-dmg}"
ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
APP_NAME="Vibeify"
BUNDLE_ID="com.local.vibeify"
VERSION="$(node -p "require('$ROOT_DIR/package.json').version")"

ELECTRON_APP="$ROOT_DIR/node_modules/electron/dist/Electron.app"
if [ ! -d "$ELECTRON_APP" ]; then
  echo "Electron.app not found at $ELECTRON_APP — installing binary..."
  node "$ROOT_DIR/node_modules/electron/install.js"
fi

STAGE_DIR="$ROOT_DIR/.pkg-stage"
PAYLOAD_ROOT="$STAGE_DIR/payload"
APP_DIR="$PAYLOAD_ROOT/Applications/${APP_NAME}.app"
CONTENTS_DIR="$APP_DIR/Contents"
RES_DIR="$CONTENTS_DIR/Resources"
APP_PAYLOAD_DIR="$RES_DIR/app"
RELEASE_DIR="$ROOT_DIR/release"

echo "[1/5] Building production frontend bundle..."
cd "$ROOT_DIR"
npm run build

echo "[2/5] Preparing Electron.app bundle..."
rm -rf "$STAGE_DIR"
mkdir -p "$PAYLOAD_ROOT/Applications" "$RELEASE_DIR"
cp -R "$ELECTRON_APP" "$APP_DIR"
rm -rf "$RES_DIR/default_app.asar"
mkdir -p "$APP_PAYLOAD_DIR/server" "$APP_PAYLOAD_DIR/electron"

echo "[3/5] Generating macOS AppIcon.icns from Vibeify logo..."
ICON_PNG="$STAGE_DIR/icon_1024.png"
ICONSET_DIR="$STAGE_DIR/AppIcon.iconset"
mkdir -p "$ICONSET_DIR"
sips -s format png -z 1024 1024 "$ROOT_DIR/public/vibeify-logo.jpg" --out "$ICON_PNG" >/dev/null

sips -z 16 16     "$ICON_PNG" --out "$ICONSET_DIR/icon_16x16.png" >/dev/null
sips -z 32 32     "$ICON_PNG" --out "$ICONSET_DIR/icon_16x16@2x.png" >/dev/null
sips -z 32 32     "$ICON_PNG" --out "$ICONSET_DIR/icon_32x32.png" >/dev/null
sips -z 64 64     "$ICON_PNG" --out "$ICONSET_DIR/icon_32x32@2x.png" >/dev/null
sips -z 128 128   "$ICON_PNG" --out "$ICONSET_DIR/icon_128x128.png" >/dev/null
sips -z 256 256   "$ICON_PNG" --out "$ICONSET_DIR/icon_128x128@2x.png" >/dev/null
sips -z 256 256   "$ICON_PNG" --out "$ICONSET_DIR/icon_256x256.png" >/dev/null
sips -z 512 512   "$ICON_PNG" --out "$ICONSET_DIR/icon_256x256@2x.png" >/dev/null
sips -z 512 512   "$ICON_PNG" --out "$ICONSET_DIR/icon_512x512.png" >/dev/null
cp "$ICON_PNG"    "$ICONSET_DIR/icon_512x512@2x.png"
iconutil -c icns "$ICONSET_DIR" -o "$RES_DIR/AppIcon.icns"
cp "$RES_DIR/AppIcon.icns" "$RES_DIR/electron.icns"

echo "[4/5] Bundling Electron app, server, yt-dlp, and frontend dist..."
cp -R "$ROOT_DIR/dist" "$APP_PAYLOAD_DIR/dist"
cp "$ROOT_DIR/electron/main.cjs" "$APP_PAYLOAD_DIR/electron/main.cjs"
cp "$ROOT_DIR/server/index.mjs" "$APP_PAYLOAD_DIR/server/index.mjs"
cp -R "$ROOT_DIR/server/bin" "$APP_PAYLOAD_DIR/server/bin"
chmod 755 "$APP_PAYLOAD_DIR/server/bin/yt-dlp-bundle/yt-dlp_macos" 2>/dev/null || true

cat > "$APP_PAYLOAD_DIR/package.json" <<'EOF'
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

npm --prefix "$APP_PAYLOAD_DIR" install --omit=dev --no-audit --no-fund --silent

cat > "$APP_PAYLOAD_DIR/.env" <<'EOF'
API_PORT=34157
SERVE_DIST=1
EOF

PLIST="$CONTENTS_DIR/Info.plist"
/usr/libexec/PlistBuddy -c "Set :CFBundleName ${APP_NAME}" "$PLIST"
/usr/libexec/PlistBuddy -c "Set :CFBundleDisplayName ${APP_NAME}" "$PLIST"
/usr/libexec/PlistBuddy -c "Set :CFBundleIdentifier ${BUNDLE_ID}" "$PLIST"
/usr/libexec/PlistBuddy -c "Set :CFBundleShortVersionString ${VERSION}" "$PLIST"
/usr/libexec/PlistBuddy -c "Set :CFBundleVersion 1" "$PLIST"
/usr/libexec/PlistBuddy -c "Set :CFBundleIconFile AppIcon.icns" "$PLIST"

if command -v codesign >/dev/null 2>&1; then
  codesign --force --deep --sign - "$APP_DIR" >/dev/null 2>&1 || true
fi

if [ "$MODE" = "pkg" ] || [ "$MODE" = "all" ]; then
  echo "[5/5] Building macOS .pkg installer..."
  COMPONENT_PKG="$STAGE_DIR/Vibeify-component.pkg"
  FINAL_PKG="$RELEASE_DIR/Vibeify-${VERSION}.pkg"
  pkgbuild \
    --root "$PAYLOAD_ROOT" \
    --identifier "$BUNDLE_ID" \
    --version "$VERSION" \
    --install-location "/" \
    "$COMPONENT_PKG"
  productbuild \
    --package "$COMPONENT_PKG" \
    "$FINAL_PKG"
  echo "Built PKG: $FINAL_PKG"
  ls -lh "$FINAL_PKG"
fi

if [ "$MODE" = "dmg" ] || [ "$MODE" = "all" ]; then
  echo "[5/5] Building macOS .dmg disk image..."
  DMG_STAGE="$STAGE_DIR/dmg-root"
  FINAL_DMG="$RELEASE_DIR/Vibeify-${VERSION}.dmg"
  mkdir -p "$DMG_STAGE"
  cp -R "$APP_DIR" "$DMG_STAGE/${APP_NAME}.app"
  ln -s /Applications "$DMG_STAGE/Applications"
  rm -f "$FINAL_DMG"
  hdiutil create \
    -volname "$APP_NAME" \
    -srcfolder "$DMG_STAGE" \
    -ov \
    -format UDZO \
    "$FINAL_DMG"
  echo "Built DMG: $FINAL_DMG"
  ls -lh "$FINAL_DMG"
fi

rm -rf "$STAGE_DIR"
