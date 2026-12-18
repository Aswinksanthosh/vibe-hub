#!/usr/bin/env bash
# Bazzite: choose the screen mode by the HDMI cable, at every boot.
#   cable plugged in at boot -> Steam Gaming Mode on the TV      no cable -> the KDE desktop on the laptop screen
#   bash linux/screen-by-cable.sh --print    show what it would pick right now and what would be installed (changes nothing, no password)
#   bash linux/screen-by-cable.sh            install (asks for your password once)
#   bash linux/screen-by-cable.sh --status   say whether it is installed and what it chose at the last boot
#   bash linux/screen-by-cable.sh --remove   take it away again (Bazzite then starts Gaming Mode as before)
# It touches: /etc/vibehub/pick-session.sh, /etc/systemd/system/vibehub-pick-session.service, /etc/sddm.conf.d/zz-vibehub-session.conf.
# It never changes ~/.config/environment.d/10-gamescope-session.conf or any file of Bazzite. Untested on a real Bazzite from where it was written.
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PICK_SRC="$HERE/pick-session.sh"
PICK=/etc/vibehub/pick-session.sh
UNITFILE=/etc/systemd/system/vibehub-pick-session.service
CONF=/etc/sddm.conf.d/zz-vibehub-session.conf

UNIT_TEXT="[Unit]
Description=Vibe Hub: pick Gaming Mode (HDMI plugged in) or the laptop desktop (no HDMI) before the login screen
Before=sddm.service display-manager.service
After=systemd-udevd.service

[Service]
Type=oneshot
ExecStart=$PICK
TimeoutStartSec=30

[Install]
WantedBy=graphical.target
"

case "${1:-}" in
  --print)
    echo "== Unit that would be written to $UNITFILE =="; printf '%s\n' "$UNIT_TEXT"
    echo "== What it would pick right now (dry run, nothing written) =="
    tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
    CONF_DIR="$tmp" WAIT_SECS=0 bash "$PICK_SRC" && cat "$tmp/zz-vibehub-session.conf" 2>/dev/null || true
    echo "== Video ports =="; for s in /sys/class/drm/card*-*/status; do if [ -r "$s" ]; then echo "$s: $(cat "$s")"; fi; done
    ;;
  --status)
    systemctl is-enabled vibehub-pick-session.service 2>&1 || true
    if [ -f "$CONF" ]; then echo "== $CONF =="; cat "$CONF"; else echo "(no $CONF: it is removed a minute after boot on purpose; the journal below says what it chose)"; fi
    journalctl -b -u vibehub-pick-session.service --no-pager 2>/dev/null | tail -5 || true
    ;;
  --remove)
    sudo systemctl disable vibehub-pick-session.service 2>/dev/null || true
    sudo systemctl stop vibehub-pick-clean.timer 2>/dev/null || true
    sudo rm -f "$UNITFILE" "$PICK" "$CONF"
    sudo rmdir /etc/vibehub 2>/dev/null || true
    sudo systemctl daemon-reload
    echo "Removed. Bazzite starts Gaming Mode as before from the next boot."
    ;;
  "")
    [ -f "$PICK_SRC" ] || { echo "pick-session.sh not found next to this script."; exit 1; }
    sudo mkdir -p /etc/vibehub
    sudo install -m 0755 -o root -g root "$PICK_SRC" "$PICK"
    printf '%s\n' "$UNIT_TEXT" | sudo tee "$UNITFILE" >/dev/null
    sudo systemctl daemon-reload
    sudo systemctl enable vibehub-pick-session.service
    echo "Installed. It decides at the next boot. To try it now without rebooting: sudo $PICK && cat $CONF   (then reboot to really use it)"
    ;;
  *) echo "Unknown option: $1 (use --print, --status, --remove or nothing)"; exit 1 ;;
esac
