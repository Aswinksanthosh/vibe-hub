#!/usr/bin/env bash
# Bazzite: choose the SCREEN of Gaming Mode by the HDMI cable, at every boot (Gaming Mode always starts).
#   cable plugged in at boot -> Gaming Mode on the TV      no cable -> Gaming Mode on the laptop screen
#   bash linux/screen-by-cable.sh --print    show what it would pick right now and what would be installed (changes nothing, no password)
#   bash linux/screen-by-cable.sh            install (asks for your password once)
#   bash linux/screen-by-cable.sh --status   say whether it is installed and what it chose at the last boot
#   bash linux/screen-by-cable.sh --remove   take it away again (and its TV file; Bazzite then does what it does by itself)
# It touches: /etc/vibehub/pick-session.sh, /etc/systemd/system/vibehub-pick-session.service, /etc/environment.d/zz-vibehub-tv.conf (and removes the old /etc/sddm.conf.d/zz-vibehub-session.conf).
# It never changes anything in your home folder or any file of Bazzite. Untested on a real Bazzite from where it was written.
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PICK_SRC="$HERE/pick-session.sh"
PICK=/etc/vibehub/pick-session.sh
UNITFILE=/etc/systemd/system/vibehub-pick-session.service
CONF=/etc/environment.d/zz-vibehub-tv.conf
OLDCONF=/etc/sddm.conf.d/zz-vibehub-session.conf

UNIT_TEXT="[Unit]
Description=Vibe Hub: Gaming Mode on the TV (HDMI plugged in) or on the laptop screen (no HDMI), decided before the login screen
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
    ENV_DIR="$tmp" OLD_SDDM_FILE="$tmp/old" WAIT_SECS=0 bash "$PICK_SRC" && { cat "$tmp/zz-vibehub-tv.conf" 2>/dev/null || echo "(no TV file: Gaming Mode on the laptop screen)"; } || true
    echo "== Video ports =="; for s in /sys/class/drm/card*-*/status; do if [ -r "$s" ]; then echo "$s: $(cat "$s")"; fi; done
    ;;
  --status)
    systemctl is-enabled vibehub-pick-session.service 2>&1 || true
    if [ -f "$CONF" ]; then echo "== $CONF =="; cat "$CONF"; else echo "(no $CONF: no cable at the last boot, so Gaming Mode is on the laptop screen)"; fi
    journalctl -b -u vibehub-pick-session.service --no-pager 2>/dev/null | tail -5 || true
    ;;
  --remove)
    sudo systemctl disable vibehub-pick-session.service 2>/dev/null || true
    sudo systemctl stop vibehub-pick-clean.timer 2>/dev/null || true
    sudo rm -f "$UNITFILE" "$PICK" "$CONF" "$OLDCONF"
    sudo rmdir /etc/vibehub 2>/dev/null || true
    sudo systemctl daemon-reload
    echo "Removed. From the next boot Bazzite starts Gaming Mode by itself, without the TV file."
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
