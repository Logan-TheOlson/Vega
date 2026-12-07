#!/usr/bin/env bash
# Builds Vega as an AppImage and copies it into ~/Applications, where the launcher finds it.
# Run it after each release:  npm run release:local
# The same with VEGA_DEV=1 (npm run release:dev) installs a separate "Vega Dev" app beside it: its own launcher entry, its own
# workspace and settings (another app identifier), and it never updates itself, so the stable Vega is left alone.
set -euo pipefail
cd "$(dirname "$0")/.."

DEST="${VEGA_APPS_DIR:-$HOME/Applications}"
if [ "${VEGA_DEV:-}" = 1 ]; then NAME="Vega Dev"; SLUG=vega-dev; EXTRA=(--config src-tauri/tauri.dev-build.json); else NAME="Vega"; SLUG=vega; EXTRA=(--config '{"bundle":{"createUpdaterArtifacts":false}}'); fi
command -v appimagetool >/dev/null || { echo "appimagetool is not installed (try: yay -S appimagetool-bin)" >&2; exit 1; }

# Tauri builds the app folder (Vega.AppDir) and then tries to pack it itself. That last step fails on this
# machine, so its error is ignored and appimagetool does the packing. NO_STRIP: linuxdeploy's strip fails on Arch.
START=$(date +%s)
NO_STRIP=true npm run tauri build -- --bundles appimage "${EXTRA[@]}" || true
APPDIR="src-tauri/target/release/bundle/appimage/$NAME.AppDir"
[ -d "$APPDIR" ] && [ "$(stat -c %Y "$APPDIR")" -ge "$START" ] || { echo "Tauri did not produce a fresh $APPDIR" >&2; exit 1; }
APPIMAGE="src-tauri/target/release/bundle/appimage/$NAME.AppImage"
chmod -R a+rX "$APPDIR" && chmod a+rx "$APPDIR/AppRun" # the build leaves group-only permissions, which appimagetool rejects
# Tells AppImageLauncher's background service not to add its own "Vega (1)" launcher entry beside ours.
for d in "$APPDIR"/*.desktop "$APPDIR"/usr/share/applications/*.desktop; do [ -f "$d" ] && ! grep -q '^X-AppImage-Integrate' "$d" && echo 'X-AppImage-Integrate=false' >> "$d"; done
ARCH=x86_64 appimagetool "$APPDIR" "$APPIMAGE"
FILE="${NAME// /-}.AppImage"

mkdir -p "$DEST"
cp -f "$APPIMAGE" "$DEST/$FILE.new"
chmod +x "$DEST/$FILE.new"
mv -f "$DEST/$FILE.new" "$DEST/$FILE" # replaces the old copy in one step, even if it is running

# One-time launcher entry and icon.
ICONS="$HOME/.local/share/icons/hicolor/128x128/apps"
mkdir -p "$ICONS" "$HOME/.local/share/applications"
cp -f src-tauri/icons/128x128.png "$ICONS/$SLUG.png"
cat > "$HOME/.local/share/applications/$SLUG.desktop" <<DESKTOP
[Desktop Entry]
Type=Application
Name=$NAME
Comment=Calendar, tasks and notes
Exec=env APPIMAGELAUNCHER_DISABLE=1 $DEST/$FILE %U
TryExec=$DEST/$FILE
Icon=$SLUG
Terminal=false
Categories=Office;
DESKTOP
update-desktop-database "$HOME/.local/share/applications" 2>/dev/null || true

# AppImageLauncher notices the replaced file a moment later and adds its own "Vega (1)" entry beside ours; take it away again.
(
  for _ in 1 2 3 4 5 6 7 8; do
    sleep 4
    rm -f "$HOME"/.local/share/applications/appimagekit_*-"${NAME// /_}".desktop "$HOME"/.local/share/icons/hicolor/*/apps/appimagekit_*_"$SLUG".png
  done
  update-desktop-database "$HOME/.local/share/applications" 2>/dev/null || true
) >/dev/null 2>&1 &

echo "Installed $DEST/$FILE ($(du -h "$DEST/$FILE" | cut -f1))"
