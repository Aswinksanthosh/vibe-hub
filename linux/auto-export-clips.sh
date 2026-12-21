#!/usr/bin/env bash
# Bazzite: make the Steam-clips-to-one-folder job run by itself (every 2 minutes and 1 minute after login). No password needed.
#   bash linux/auto-export-clips.sh            install and start
#   bash linux/auto-export-clips.sh --status   is it on, and the last lines it printed
#   bash linux/auto-export-clips.sh --now      run once right now (also useful to see errors)
#   bash linux/auto-export-clips.sh --doctor   print everything needed to see why a clip did not appear (no secrets)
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
  --doctor)
    echo "== timer"; systemctl --user is-enabled vibehub-clip-export.timer 2>&1 || true; systemctl --user is-active vibehub-clip-export.timer 2>&1 || true
    systemctl --user list-timers vibehub-clip-export.timer --no-pager 2>&1 | head -3 | cut -c1-150
    echo "== last runs"; journalctl --user -u vibehub-clip-export.service --no-pager -n 8 2>/dev/null | cut -c1-150
    echo "== ffmpeg"; command -v ffmpeg || echo "ffmpeg NOT FOUND"
    for c in "$HOME"/.local/share/Steam/userdata/*/gamerecordings/clips; do
      echo "== Steam clips waiting: $c"; ls -lt --time-style=+%F_%T "$c" 2>/dev/null | head -6 | cut -c1-110
    done
    echo "== recordings (video/)"; ls -d "$HOME"/.local/share/Steam/userdata/*/gamerecordings/video/bg_* 2>/dev/null | wc -l
    echo "== failed (skipped for 20 min)"; ls -lt --time-style=+%F_%T "$HOME/Videos/Clips/.failed" 2>/dev/null | head -5 | cut -c1-110
    echo "== done list"; ls "${XDG_STATE_HOME:-$HOME/.local/state}/vibehub/clips-done" 2>/dev/null | wc -l
    echo "== newest mp4"; ls -lt --time-style=+%F_%T "$HOME/Videos/Clips" 2>/dev/null | head -5 | cut -c1-110
    echo "== run once now"; bash "$JOB" 2>&1 | tail -5
    ;;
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
  *) echo "Unknown option: $1 (use --status, --now, --doctor, --remove or nothing)"; exit 1 ;;
esac
