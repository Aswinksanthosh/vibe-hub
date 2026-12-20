#!/usr/bin/env bash
# Runs as root BEFORE the login screen (sddm) starts, on every boot. Gaming Mode always starts (Bazzite's own choice).
# It only decides the SCREEN, by the HDMI cable:
#   an HDMI port is connected -> writes /etc/environment.d/zz-vibehub-tv.conf (DRI_PRIME=1 and OUTPUT_CONNECTOR=HDMI-A-1,eDP-1,*): Gaming Mode on the TV
#   no HDMI port is connected -> removes that file: Gaming Mode on the laptop screen, exactly as a fresh Bazzite does it
# It never edits Bazzite's files or your own ~/.config files. It also removes the old zz-vibehub-session.conf of the first version (that one forced the desktop).
# Installed by linux/screen-by-cable.sh. The folders can be replaced with environment variables (only the tests do that).
set -u
DRM_DIR="${DRM_DIR:-/sys/class/drm}"
ENV_DIR="${ENV_DIR:-/etc/environment.d}"
OLD_SDDM_FILE="${OLD_SDDM_FILE:-/etc/sddm.conf.d/zz-vibehub-session.conf}"
WAIT_SECS="${WAIT_SECS:-8}"
OUT="$ENV_DIR/zz-vibehub-tv.conf"

hdmi_connected() {
  local f
  for f in "$DRM_DIR"/card*-HDMI-*/status; do
    [ -r "$f" ] && [ "$(cat "$f" 2>/dev/null)" = "connected" ] && return 0
  done
  return 1
}

rm -f "$OLD_SDDM_FILE"

# The Nvidia card can show up a few seconds late: look for the cable for up to WAIT_SECS seconds.
n=0
until hdmi_connected || [ "$n" -ge $((WAIT_SECS * 2)) ]; do sleep 0.5; n=$((n + 1)); done

if hdmi_connected; then
  mkdir -p "$ENV_DIR" || exit 0
  printf '# Written by vibehub-pick-session.service at boot: an HDMI port is connected (Gaming Mode on the TV)\nDRI_PRIME=1\nOUTPUT_CONNECTOR=HDMI-A-1,eDP-1,*\n' > "$OUT" || rm -f "$OUT"
  echo "vibehub-pick-session: an HDMI port is connected -> Gaming Mode on the TV"
else
  rm -f "$OUT"
  echo "vibehub-pick-session: no HDMI port is connected -> Gaming Mode on the laptop screen"
fi
