#!/usr/bin/env bash
# One-time setup (Bazzite) for the Vibe Hub's Gaming Mode card. It installs TWO small things (asks for your password once):
#   1. a polkit rule: lets YOUR user start and stop ONLY sddm.service (Gaming Mode) and vibehub-desktop.service (the laptop desktop). Nothing else.
#   2. a systemd unit vibehub-desktop.service: starts the KDE desktop on the laptop screen (like dbus-run-session startplasma-wayland on a text login).
#      It never starts at boot and has no [Install] part. It Conflicts with sddm, so starting one stops the other.
#   bash linux/allow-gaming-switch.sh            install (run it again any time: it just rewrites the two files)
#   bash linux/allow-gaming-switch.sh --print    only show what would be written
#   bash linux/allow-gaming-switch.sh --remove   take both away again
# Untested on a real Bazzite from where it was written.
set -euo pipefail

RULE=/etc/polkit-1/rules.d/49-vibehub-gaming-mode.rules
UNITFILE=/etc/systemd/system/vibehub-desktop.service
NAME="$(id -un)"
case "$NAME" in ''|*[!a-z0-9_-]*|[0-9-]*) echo "Unusual user name '$NAME'; not writing anything."; exit 1 ;; esac

RULE_TEXT="// Vibe Hub: lets the user '$NAME' start and stop the login screen (Steam Gaming Mode) and the laptop desktop without a password. Nothing else.
polkit.addRule(function (action, subject) {
  var unit = action.lookup(\"unit\");
  var verb = action.lookup(\"verb\");
  if (action.id == \"org.freedesktop.systemd1.manage-units\" &&
      (unit == \"sddm.service\" || unit == \"vibehub-desktop.service\") &&
      (verb == \"start\" || verb == \"stop\") &&
      subject.user == \"$NAME\") {
    return polkit.Result.YES;
  }
});
"

DBUS="$(command -v dbus-run-session || true)"
PLASMA="$(command -v startplasma-wayland || true)"
CHVT="$(command -v chvt || true)"
UNIT_TEXT=""
if [ -n "$DBUS" ] && [ -n "$PLASMA" ] && [ -n "$CHVT" ]; then
UNIT_TEXT="[Unit]
Description=Vibe Hub: KDE desktop on the laptop screen (started from the phone, never at boot)
After=systemd-user-sessions.service
Conflicts=sddm.service

[Service]
Type=simple
User=$NAME
PAMName=login
TTYPath=/dev/tty3
StandardInput=tty
StandardOutput=journal
StandardError=journal
TTYReset=yes
TTYVHangup=yes
UtmpIdentifier=tty3
UtmpMode=user
WorkingDirectory=~
Environment=XDG_SESSION_TYPE=wayland
ExecStartPre=+$CHVT 3
ExecStart=$DBUS $PLASMA
"
fi

case "${1:-}" in
  --print)
    printf '%s\n----\n' "$RULE_TEXT"
    if [ -n "$UNIT_TEXT" ]; then printf '%s' "$UNIT_TEXT"; else echo "(the desktop unit is not written: dbus-run-session, startplasma-wayland or chvt was not found)"; fi ;;
  --remove)
    sudo systemctl stop vibehub-desktop.service 2>/dev/null || true
    sudo rm -f "$RULE" "$UNITFILE" && sudo systemctl daemon-reload && echo "Both files removed." ;;
  *)
    printf '%s' "$RULE_TEXT" | sudo tee "$RULE" >/dev/null && sudo chmod 644 "$RULE"
    if [ -n "$UNIT_TEXT" ]; then
      printf '%s' "$UNIT_TEXT" | sudo tee "$UNITFILE" >/dev/null && sudo chmod 644 "$UNITFILE" && sudo systemctl daemon-reload
      echo "Done. The Hub can now switch between Gaming Mode (TV) and the desktop (laptop screen). Undo with:  bash linux/allow-gaming-switch.sh --remove"
    else
      echo "The permission rule is installed, but the one-tap desktop was NOT: dbus-run-session, startplasma-wayland or chvt is missing."
    fi ;;
esac
