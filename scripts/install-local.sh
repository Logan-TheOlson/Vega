#!/usr/bin/env bash
# Builds Vega as an AppImage and copies it into ~/Applications, where the launcher finds it.
# Run it after each release:  npm run release:local
set -euo pipefail
cd "$(dirname "$0")/.."

DEST="${VEGA_APPS_DIR:-$HOME/Applications}"
command -v appimagetool >/dev/null || { echo "appimagetool is not installed (try: yay -S appimagetool-bin)" >&2; exit 1; }

# Tauri builds the app folder (Vega.AppDir) and then tries to pack it itself. That last step fails on this
# machine, so its error is ignored and appimagetool does the packing. NO_STRIP: linuxdeploy's strip fails on Arch.
START=$(date +%s)
NO_STRIP=true npm run tauri build -- --bundles appimage --config '{"bundle":{"createUpdaterArtifacts":false}}' || true
APPDIR=src-tauri/target/release/bundle/appimage/Vega.AppDir
[ -d "$APPDIR" ] && [ "$(stat -c %Y "$APPDIR")" -ge "$START" ] || { echo "Tauri did not produce a fresh $APPDIR" >&2; exit 1; }
APPIMAGE=src-tauri/target/release/bundle/appimage/Vega.AppImage
chmod -R a+rX "$APPDIR" && chmod a+rx "$APPDIR/AppRun" # the build leaves group-only permissions, which appimagetool rejects
ARCH=x86_64 appimagetool "$APPDIR" "$APPIMAGE"

mkdir -p "$DEST"
cp -f "$APPIMAGE" "$DEST/Vega.AppImage.new"
chmod +x "$DEST/Vega.AppImage.new"
mv -f "$DEST/Vega.AppImage.new" "$DEST/Vega.AppImage" # replaces the old copy in one step, even if it is running

# One-time launcher entry and icon.
ICONS="$HOME/.local/share/icons/hicolor/128x128/apps"
mkdir -p "$ICONS" "$HOME/.local/share/applications"
cp -f src-tauri/icons/128x128.png "$ICONS/vega.png"
cat > "$HOME/.local/share/applications/vega.desktop" <<DESKTOP
[Desktop Entry]
Type=Application
Name=Vega
Comment=Calendar, tasks and notes
Exec=env APPIMAGELAUNCHER_DISABLE=1 $DEST/Vega.AppImage %U
TryExec=$DEST/Vega.AppImage
Icon=vega
Terminal=false
Categories=Office;
DESKTOP
update-desktop-database "$HOME/.local/share/applications" 2>/dev/null || true

# AppImageLauncher notices the replaced file a moment later and adds its own "Vega (1)" entry beside ours; take it away again.
(
  for _ in 1 2 3 4 5 6 7 8; do
    sleep 4
    rm -f "$HOME"/.local/share/applications/appimagekit_*-Vega.desktop "$HOME"/.local/share/icons/hicolor/*/apps/appimagekit_*_vega.png
  done
  update-desktop-database "$HOME/.local/share/applications" 2>/dev/null || true
) >/dev/null 2>&1 &

echo "Installed $DEST/Vega.AppImage ($(du -h "$DEST/Vega.AppImage" | cut -f1))"
