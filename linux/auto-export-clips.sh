#!/usr/bin/env bash
# Bazzite: make the Steam-clips-to-one-folder job run by itself (every 2 minutes and 1 minute after login). No password needed.
#   bash linux/auto-export-clips.sh            install and start
#   bash linux/auto-export-clips.sh --status   is it on, and the last lines it printed
#   bash linux/auto-export-clips.sh --now      run once right now (also useful to see errors)
#   bash linux/auto-export-clips.sh --remove   turn it off (your .mp4 files stay)
# It touches only: ~/.config/systemd/user/vibehub-clip-export.service and .timer. See linux/export-clips.sh for what the job does.
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
JOB="$HERE/export-clips.sh"
UD="$HOME/.config/systemd/user"
SERVICE_TEXT="[Unit]
Description=Vibe Hub: turn Steam clips into one folder of .mp4 files

[Service]
Type=oneshot
ExecStart=/usr/bin/bash $JOB
Nice=10
"
TIMER_TEXT="[Unit]
Description=Vibe Hub: look for new Steam clips every 2 minutes

[Timer]
OnBootSec=1min
OnUnitActiveSec=2min

[Install]
WantedBy=timers.target
"
case "${1:-}" in
  --status)
    systemctl --user is-enabled vibehub-clip-export.timer 2>&1 || true
    journalctl --user -u vibehub-clip-export.service --no-pager -n 8 2>/dev/null || true
    ls -1 "$HOME/Videos/Clips" 2>/dev/null | tail -5
    ;;
  --now) bash "$JOB" ;;
  --remove)
    systemctl --user disable --now vibehub-clip-export.timer 2>/dev/null || true
    rm -f "$UD/vibehub-clip-export.service" "$UD/vibehub-clip-export.timer"
    systemctl --user daemon-reload
    echo "Turned off. The .mp4 files in ~/Videos/Clips stay."
    ;;
  "")
    [ -f "$JOB" ] || { echo "export-clips.sh not found next to this script."; exit 1; }
    mkdir -p "$UD"
    printf '%s' "$SERVICE_TEXT" > "$UD/vibehub-clip-export.service"
    printf '%s' "$TIMER_TEXT" > "$UD/vibehub-clip-export.timer"
    systemctl --user daemon-reload
    systemctl --user enable --now vibehub-clip-export.timer
    echo "On. New clips become .mp4 files in ~/Videos/Clips within a couple of minutes. Check: bash $0 --status"
    ;;
  *) echo "Unknown option: $1 (use --status, --now, --remove or nothing)"; exit 1 ;;
esac
