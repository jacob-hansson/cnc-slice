#!/usr/bin/env bash
# Builds a native double-clickable "CNC Slice.app" macOS launcher with a custom Retina AppIcon.icns.
# You can double-click "CNC Slice.app" in Finder, drag it to your Dock, or move it to /Applications!
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
APP_PATH="$REPO_DIR/CNC Slice.app"
ICON_SRC="$REPO_DIR/public/icon-1024.png"
FAVICON_OUT="$REPO_DIR/public/favicon.png"
ICONSET_DIR="$REPO_DIR/.iconset-build.iconset"

echo "1/3 Generating CNC Slice 1024x1024 icon & browser favicon..."
python3 "$REPO_DIR/scripts/generate-icon.py" "$ICON_SRC" "$FAVICON_OUT"

echo "2/3 Assembling multi-resolution macOS AppIcon.icns..."
rm -rf "$ICONSET_DIR" "$APP_PATH"
mkdir -p "$ICONSET_DIR"
mkdir -p "$APP_PATH/Contents/MacOS" "$APP_PATH/Contents/Resources"

sips -z 16 16     "$ICON_SRC" --out "$ICONSET_DIR/icon_16x16.png" >/dev/null
sips -z 32 32     "$ICON_SRC" --out "$ICONSET_DIR/icon_16x16@2x.png" >/dev/null
sips -z 32 32     "$ICON_SRC" --out "$ICONSET_DIR/icon_32x32.png" >/dev/null
sips -z 64 64     "$ICON_SRC" --out "$ICONSET_DIR/icon_32x32@2x.png" >/dev/null
sips -z 128 128   "$ICON_SRC" --out "$ICONSET_DIR/icon_128x128.png" >/dev/null
sips -z 256 256   "$ICON_SRC" --out "$ICONSET_DIR/icon_128x128@2x.png" >/dev/null
sips -z 256 256   "$ICON_SRC" --out "$ICONSET_DIR/icon_256x256.png" >/dev/null
sips -z 512 512   "$ICON_SRC" --out "$ICONSET_DIR/icon_256x256@2x.png" >/dev/null
sips -z 512 512   "$ICON_SRC" --out "$ICONSET_DIR/icon_512x512.png" >/dev/null
cp "$ICON_SRC"    "$ICONSET_DIR/icon_512x512@2x.png"

iconutil -c icns "$ICONSET_DIR" -o "$APP_PATH/Contents/Resources/AppIcon.icns"
rm -rf "$ICONSET_DIR"

echo "3/3 Writing CNC Slice.app bundle..."
cat > "$APP_PATH/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key>
  <string>CNC Slice</string>
  <key>CFBundleDisplayName</key>
  <string>CNC Slice</string>
  <key>CFBundleIdentifier</key>
  <string>com.jacobhansson.cncslice</string>
  <key>CFBundleVersion</key>
  <string>0.8.0</string>
  <key>CFBundleShortVersionString</key>
  <string>0.8</string>
  <key>CFBundleExecutable</key>
  <string>cnc-slice-launcher</string>
  <key>CFBundleIconFile</key>
  <string>AppIcon</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>LSMinimumSystemVersion</key>
  <string>12.0</string>
  <key>LSUIElement</key>
  <true/>
  <key>NSHighResolutionCapable</key>
  <true/>
</dict>
</plist>
PLIST

cat > "$APP_PATH/Contents/MacOS/cnc-slice-launcher" <<LAUNCHER
#!/usr/bin/env bash
set -euo pipefail

# Locate repo whether CNC Slice.app sits inside the project folder OR was moved to /Applications or Desktop!
BUNDLE_PARENT="\$(cd "\$(dirname "\$0")/../../.." && pwd)"
FALLBACK_REPO="${REPO_DIR}"

if [ -f "\$BUNDLE_PARENT/Start CNC Slice.command" ]; then
  TARGET_DIR="\$BUNDLE_PARENT"
elif [ -f "\$FALLBACK_REPO/Start CNC Slice.command" ]; then
  TARGET_DIR="\$FALLBACK_REPO"
else
  osascript -e 'display alert "CNC Slice Project Not Found" message "Could not find Start CNC Slice.command. Re-run npm run make-app inside your CNC_slice repo folder." as critical' >/dev/null 2>&1 || true
  exit 1
fi

exec bash "\$TARGET_DIR/Start CNC Slice.command"
LAUNCHER

chmod +x "$APP_PATH/Contents/MacOS/cnc-slice-launcher"
chmod +x "$REPO_DIR/Start CNC Slice.command" "$REPO_DIR/Stop CNC Slice.command"

# Refresh Finder icon cache for the new .app bundle
touch "$APP_PATH"
echo "Done! Built native launcher: $APP_PATH"
echo "Tip: Double-click 'CNC Slice.app' in Finder or drag it into your Dock!"
