#!/usr/bin/env bash
# One-time setup (Bazzite) for the Vibe Hub's Power card (Settings): power mode, sleep timer, battery charge limit. Asks for your password once.
# It installs:
#   1. /etc/vibehub/set-battery-limit.sh  - a tiny root helper: writes 50, 60, 80 or 100 into the battery's charge limit and remembers it
#   2. vibehub-battery-limit@.service     - runs the helper for ONE of those four values (the phone can only pick from them)
#   3. vibehub-battery-limit-restore.service - puts the remembered value back at every boot (the limit is lost on restart otherwise)
#   4. a polkit rule that lets YOUR user start exactly those four units (50, 60, 80, 100), switch the power profile, and power off / restart / suspend the laptop. Nothing else.
# Power mode and the sleep timer need no root: powerprofilesctl and KDE's own settings file.
#   bash linux/allow-power-control.sh            install (run again any time: it just rewrites the files)
#   bash linux/allow-power-control.sh --print    only show what would be written
#   bash linux/allow-power-control.sh --remove   take everything away again (the battery limit goes back to 100)
# If you made `battery-limit-50.service` by hand earlier, installing this turns that one off (this one replaces it).
# Untested on a real Bazzite from where it was written.
set -euo pipefail

HELPER=/etc/vibehub/set-battery-limit.sh
UNIT=/etc/systemd/system/vibehub-battery-limit@.service
RESTORE=/etc/systemd/system/vibehub-battery-limit-restore.service
RULE=/etc/polkit-1/rules.d/49-vibehub-power.rules
OLD=/etc/systemd/system/battery-limit-50.service
NAME="$(id -un)"
case "$NAME" in ''|*[!a-z0-9_-]*|[0-9-]*) echo "Unusual user name '$NAME'; not writing anything."; exit 1 ;; esac

HELPER_TEXT='#!/bin/sh
# Written by linux/allow-power-control.sh. usage: set-battery-limit.sh 50|60|80|100|restore
SAVE=/var/lib/vibehub/battery-limit
v="${1:-}"
if [ "$v" = restore ]; then
  v="$(cat "$SAVE" 2>/dev/null || true)"
  [ -n "$v" ] || exit 0
fi
case "$v" in 50|60|80|100) ;; *) echo "bad value" >&2; exit 1 ;; esac
ok=1
for f in /sys/class/power_supply/BAT*/charge_control_end_threshold; do
  if [ -w "$f" ]; then echo "$v" > "$f" && ok=0; fi
done
[ "$ok" -eq 0 ] || { echo "no battery with a charge limit" >&2; exit 1; }
mkdir -p /var/lib/vibehub
echo "$v" > "$SAVE"
'

UNIT_TEXT="[Unit]
Description=Vibe Hub: limit battery charge to %i percent

[Service]
Type=oneshot
ExecStart=$HELPER %i
"

RESTORE_TEXT="[Unit]
Description=Vibe Hub: put the remembered battery charge limit back after a restart

[Service]
Type=oneshot
ExecStart=$HELPER restore

[Install]
WantedBy=multi-user.target
"

RULE_TEXT="// Vibe Hub: lets the user '$NAME' start ONLY these four battery-limit units, switch the power profile, and power off, restart or suspend the laptop. Nothing else.
polkit.addRule(function (action, subject) {
  if (subject.user != \"$NAME\") return;
  if (action.id == \"org.freedesktop.systemd1.manage-units\" && action.lookup(\"verb\") == \"start\") {
    var unit = action.lookup(\"unit\");
    if (unit == \"vibehub-battery-limit@50.service\" || unit == \"vibehub-battery-limit@60.service\" ||
        unit == \"vibehub-battery-limit@80.service\" || unit == \"vibehub-battery-limit@100.service\") {
      return polkit.Result.YES;
    }
  }
  if (action.id == \"net.hadess.PowerProfiles.switch-profile\") return polkit.Result.YES;
  if (/^org\\.freedesktop\\.login1\\.(power-off|reboot|suspend)(-multiple-sessions)?\$/.test(action.id)) return polkit.Result.YES;
});
"

case "${1:-}" in
  --print)
    echo "== $HELPER =="; printf '%s\n' "$HELPER_TEXT"
    echo "== $UNIT =="; printf '%s\n' "$UNIT_TEXT"
    echo "== $RESTORE =="; printf '%s\n' "$RESTORE_TEXT"
    echo "== $RULE =="; printf '%s\n' "$RULE_TEXT"
    ;;
  --remove)
    sudo systemctl disable --now vibehub-battery-limit-restore.service 2>/dev/null || true
    sudo "$HELPER" 100 2>/dev/null || true
    sudo rm -f "$RULE" "$UNIT" "$RESTORE" "$HELPER" /var/lib/vibehub/battery-limit
    sudo rmdir /etc/vibehub /var/lib/vibehub 2>/dev/null || true
    sudo systemctl daemon-reload
    echo "Removed. The charge limit is back to 100 percent."
    ;;
  "")
    sudo mkdir -p /etc/vibehub
    printf '%s' "$HELPER_TEXT" | sudo tee "$HELPER" >/dev/null
    sudo chown root:root "$HELPER"
    sudo chmod 0755 "$HELPER"
    printf '%s\n' "$UNIT_TEXT" | sudo tee "$UNIT" >/dev/null
    printf '%s\n' "$RESTORE_TEXT" | sudo tee "$RESTORE" >/dev/null
    printf '%s' "$RULE_TEXT" | sudo tee "$RULE" >/dev/null
    if [ -f "$OLD" ]; then
      sudo systemctl disable --now battery-limit-50.service 2>/dev/null || true
      sudo rm -f "$OLD"
      echo "Turned off the hand-made battery-limit-50.service (this setup replaces it)."
    fi
    sudo systemctl daemon-reload
    sudo systemctl enable vibehub-battery-limit-restore.service
    echo "Installed. In the Hub, Settings, Power: pick a mode, a sleep time or a charge limit."
    ;;
  *) echo "Unknown option: $1 (use --print, --remove or nothing)"; exit 1 ;;
esac
