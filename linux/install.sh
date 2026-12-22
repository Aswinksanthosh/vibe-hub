#!/usr/bin/env bash
# Starts Vibe Hub by itself when a systemd Linux (Bazzite) boots, in Desktop mode AND in Steam Gaming Mode (Big Picture).
# Run it once from the vibe-hub folder:   bash linux/install.sh      (preview only:  bash linux/install.sh --print)
# It makes a USER service (normal rights, never root). Untested on a real Bazzite from where it was written.
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
NODE="$(command -v node || true)"
if [ -z "$NODE" ]; then echo "Node is not installed. Run:  brew install node"; exit 1; fi
case "$DIR$NODE" in *[[:space:]]*) echo "The folder or the node path has a space in it; please use a path without spaces."; exit 1 ;; esac

UNIT="[Unit]
Description=Vibe Hub (phone control page)

[Service]
WorkingDirectory=$DIR
ExecStart=$NODE $DIR/bin/hub.mjs
# Homebrew's folder is listed so the Console finds brew and node too
Environment=PATH=%h/.local/bin:/home/linuxbrew/.linuxbrew/bin:/usr/local/bin:/usr/bin:/bin
Restart=on-failure
RestartSec=5

[Install]
WantedBy=default.target
"

if [ "${1:-}" = "--print" ]; then printf '%s' "$UNIT"; exit 0; fi

mkdir -p "$HOME/.config/systemd/user"
printf '%s' "$UNIT" > "$HOME/.config/systemd/user/vibehub.service"
systemctl --user daemon-reload
systemctl --user enable --now vibehub.service
# lets your user services start at boot, even before anyone opens a desktop (Gaming Mode logs in by itself)
sudo loginctl enable-linger "$USER" || echo "Could not turn on 'linger'. The Hub will then start when you log in."
# a "Vibe Hub" icon on the desktop that opens the Hub on this laptop (no Tailscale needed)
bash "$DIR/linux/desktop-shortcut.sh" || echo "Could not make the desktop icon. Try again later with: bash linux/desktop-shortcut.sh"
echo "Done. The Hub now starts with Bazzite. Check it with:  systemctl --user status vibehub.service"
