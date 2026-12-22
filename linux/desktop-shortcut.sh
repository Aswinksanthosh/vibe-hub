#!/usr/bin/env bash
# Bazzite: a "Vibe Hub" icon on the desktop and in the app menu. One click opens the Hub in this laptop's own browser at
# http://127.0.0.1:8800 with its own key (no Tailscale and no phone needed). Run once:  bash linux/desktop-shortcut.sh   (--remove takes it away)
set -euo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
NODE="$(command -v node || true)"
DESK="${DESKTOP_DIR:-$(xdg-user-dir DESKTOP 2>/dev/null || echo "$HOME/Desktop")}"
APPS="${APPS_DIR:-$HOME/.local/share/applications}"
NAME="vibe-hub.desktop"
if [ "${1:-}" = "--remove" ]; then rm -f "$DESK/$NAME" "$APPS/$NAME"; echo "Removed."; exit 0; fi
if [ -z "$NODE" ]; then echo "Node is not installed. Run:  brew install node" >&2; exit 1; fi
case "$DIR$NODE" in *[[:space:]]*) echo "The folder or the node path has a space in it; please use a path without spaces." >&2; exit 1 ;; esac
TEXT="[Desktop Entry]
Type=Application
Name=Vibe Hub
Comment=Open the Vibe Hub on this laptop (no Tailscale needed)
Exec=$NODE $DIR/bin/open-local.mjs
Icon=network-workgroup
Terminal=false
Categories=Utility;
"
mkdir -p "$DESK" "$APPS"
printf '%s' "$TEXT" > "$APPS/$NAME"
printf '%s' "$TEXT" > "$DESK/$NAME"
chmod +x "$APPS/$NAME" "$DESK/$NAME"
command -v gio >/dev/null 2>&1 && gio set "$DESK/$NAME" metadata::trusted true 2>/dev/null || true
echo "Done. A 'Vibe Hub' icon is on your desktop and in the app menu. (The Hub itself must be running: bash linux/install.sh.)"
