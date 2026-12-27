#!/usr/bin/env bash
# Wake a Fire TV / Android TV over ADB and switch to HDMI 1-4 when an HDMI cable is connected.
# Reads TV_IP and TV_HDMI (1-4, default 3) from ~/.config/vibehub/tv-wake.env (never stored in GitHub).
# Usage: bash linux/tv-wake.sh [--force]
set -euo pipefail

CONF_DIR="${CONF_DIR:-$HOME/.config/vibehub}"
ENV_FILE="${ENV_FILE:-$CONF_DIR/tv-wake.env}"
DRM_DIR="${DRM_DIR:-/sys/class/drm}"
ADB_BIN="${ADB_BIN:-}"
SLEEP_BIN="${SLEEP_BIN:-sleep}"
FORCE=0
if [ "${1:-}" = "--force" ]; then
  FORCE=1
elif [ -n "${1:-}" ]; then
  echo "Usage: tv-wake.sh [--force]" >&2
  exit 2
fi

if [ ! -f "$ENV_FILE" ]; then
  echo "Not set up: $ENV_FILE is missing. Run: bash linux/tv-wake-install.sh <TV_IP> [1-4]" >&2
  exit 1
fi

TV_IP=""
TV_HDMI="3"
while IFS='=' read -r k v; do
  case "$k" in
    TV_IP) TV_IP="$v" ;;
    TV_HDMI) TV_HDMI="$v" ;;
  esac
done < "$ENV_FILE"

if ! [[ "$TV_IP" =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}$ ]]; then
  echo "Invalid TV_IP in $ENV_FILE." >&2
  exit 2
fi

case "$TV_HDMI" in
  1) HDMI_KEY=243 ;;
  2) HDMI_KEY=244 ;;
  3) HDMI_KEY=245 ;;
  4) HDMI_KEY=246 ;;
  *) echo "TV_HDMI must be 1, 2, 3 or 4." >&2; exit 2 ;;
esac

hdmi_connected() {
  local f st
  for f in "$DRM_DIR"/card*-HDMI-*/status; do
    [ -r "$f" ] || continue
    st=$(cat "$f" 2>/dev/null || true)
    if [ "$st" = "connected" ]; then
      return 0
    fi
  done
  return 1
}

if [ "$FORCE" -eq 0 ] && ! hdmi_connected; then
  echo "No HDMI cable connected: skipping TV wake."
  exit 0
fi

if [ -z "$ADB_BIN" ]; then
  for cand in "$(command -v adb 2>/dev/null || true)" "$HOME/.linuxbrew/bin/adb" "/home/linuxbrew/.linuxbrew/bin/adb" "/usr/bin/adb"; do
    if [ -n "$cand" ] && [ -x "$cand" ]; then
      ADB_BIN="$cand"
      break
    fi
  done
fi

if [ -z "$ADB_BIN" ]; then
  echo "adb not found. Install it with: brew install android-platform-tools" >&2
  exit 1
fi

TARGET="$TV_IP:5555"
CONNECTED=0
for _ in 1 2 3 4 5 6 7 8 9 10; do
  OUT=$("$ADB_BIN" connect "$TARGET" 2>&1 || true)
  if echo "$OUT" | grep -qiE "connected to|already connected"; then
    CONNECTED=1
    break
  fi
  "$SLEEP_BIN" 2
done

if [ "$CONNECTED" -eq 0 ]; then
  echo "Could not connect to TV over ADB at $TARGET." >&2
  exit 1
fi

"$ADB_BIN" -s "$TARGET" shell input keyevent 224
"$SLEEP_BIN" 2
"$ADB_BIN" -s "$TARGET" shell input keyevent "$HDMI_KEY"
echo "TV awake and switched to HDMI $TV_HDMI."
