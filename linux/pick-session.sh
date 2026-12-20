#!/usr/bin/env bash
# Runs as root BEFORE the login screen (sddm) starts, on every boot. It looks at the video ports and picks the screen mode:
#   an HDMI port is connected   -> Steam Gaming Mode (the TV)
#   no HDMI port is connected   -> the normal KDE desktop on the laptop screen
# It only writes ONE small file, /etc/sddm.conf.d/zz-vibehub-session.conf (the name sorts after Bazzite's own files, so it wins).
# It never edits Bazzite's files or your Gaming Mode config. If anything is unclear it removes its own file, so Bazzite starts as it always did.
# 60 seconds after boot the file is removed again (a transient systemd timer), so "Switch to Desktop" in Steam keeps working.
# Installed by linux/screen-by-cable.sh. The folders can be replaced with environment variables (only the tests do that).
set -u
DRM_DIR="${DRM_DIR:-/sys/class/drm}"
CONF_DIR="${CONF_DIR:-/etc/sddm.conf.d}"
SESS_DIR="${SESS_DIR:-/usr/share/wayland-sessions}"
WAIT_SECS="${WAIT_SECS:-8}"
CLEANUP_AFTER="${CLEANUP_AFTER:-60}"
case "$CLEANUP_AFTER" in ''|*[!0-9]*) CLEANUP_AFTER=60 ;; esac
OUT="$CONF_DIR/zz-vibehub-session.conf"

hdmi_connected() {
  local f
  for f in "$DRM_DIR"/card*-HDMI-*/status; do
    [ -r "$f" ] && [ "$(cat "$f" 2>/dev/null)" = "connected" ] && return 0
  done
  return 1
}

# The Gaming Mode session name Bazzite already uses on this machine (fallback: the one seen on the owner's laptop).
GAMING="$(sed -n 's/^Session=//p' "$CONF_DIR/zz-holo-autologin.conf" 2>/dev/null | head -1)"
case "$GAMING" in ''|*[!A-Za-z0-9._-]*) GAMING="gamescope-session-ogui-steam.desktop" ;; esac
DESKTOP="plasma.desktop"

# Never write a session that does not exist: a missing one would mean no screen at all.
if [ ! -f "$SESS_DIR/$GAMING" ] || [ ! -f "$SESS_DIR/$DESKTOP" ]; then
  rm -f "$OUT"
  echo "vibehub-pick-session: a session file is missing, leaving Bazzite's own choice" >&2
  exit 0
fi

# The Nvidia card can show up a few seconds late: look for the cable for up to WAIT_SECS seconds.
n=0
until hdmi_connected || [ "$n" -ge $((WAIT_SECS * 2)) ]; do sleep 0.5; n=$((n + 1)); done

if hdmi_connected; then CHOSEN="$GAMING"; WHY="an HDMI port is connected"; else CHOSEN="$DESKTOP"; WHY="no HDMI port is connected"; fi
mkdir -p "$CONF_DIR" || exit 0
printf '# Written by vibehub-pick-session.service at boot: %s\n[Autologin]\nSession=%s\n' "$WHY" "$CHOSEN" > "$OUT" || rm -f "$OUT"
echo "vibehub-pick-session: $WHY -> $CHOSEN"

# The choice is only for THIS boot: sddm reads it while it starts, then the file is removed again, so Bazzite's own "Switch to Desktop"
# (which restarts sddm and reads the files again) works as usual even with the cable plugged in. 0 = keep the file (tests only).
if [ "$CLEANUP_AFTER" -gt 0 ] && command -v systemd-run >/dev/null 2>&1; then
  systemd-run --quiet --no-block --on-active="$CLEANUP_AFTER" --unit=vibehub-pick-clean /usr/bin/rm -f "$OUT" >/dev/null 2>&1 || true
fi
