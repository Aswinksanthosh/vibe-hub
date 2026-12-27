#!/usr/bin/env bash
# Wake a TCL Fire TV over ADB, switch to HDMI 1-4, set volume (0-100), and optionally
# adjust backlight from live weather + sunset (Open-Meteo) when an HDMI cable is connected.
# Config lives ONLY in ~/.config/vibehub/tv-wake.env (never stored in GitHub).
# Usage: bash linux/tv-wake.sh [--force]
set -euo pipefail

CONF_DIR="${CONF_DIR:-$HOME/.config/vibehub}"
ENV_FILE="${ENV_FILE:-$CONF_DIR/tv-wake.env}"
DRM_DIR="${DRM_DIR:-/sys/class/drm}"
ADB_BIN="${ADB_BIN:-}"
NODE_BIN="${NODE_BIN:-}"
SLEEP_BIN="${SLEEP_BIN:-sleep}"
WEATHER_JSON="${WEATHER_JSON:-}"
FORCE=0
if [ "${1:-}" = "--force" ]; then
  FORCE=1
elif [ -n "${1:-}" ]; then
  echo "Usage: tv-wake.sh [--force]" >&2
  exit 2
fi

if [ ! -f "$ENV_FILE" ]; then
  echo "Not set up: $ENV_FILE is missing. Run: bash linux/tv-wake-install.sh <TV_IP> [1-4] [vol] [lat] [lon]" >&2
  exit 1
fi

TV_IP=""
TV_HDMI="3"
TV_VOL=""
TV_LAT=""
TV_LON=""
while IFS='=' read -r k v; do
  case "$k" in
    TV_IP) TV_IP="$v" ;;
    TV_HDMI) TV_HDMI="$v" ;;
    TV_VOL) TV_VOL="$v" ;;
    TV_LAT) TV_LAT="$v" ;;
    TV_LON) TV_LON="$v" ;;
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

if [ -n "$TV_VOL" ] && ! [[ "$TV_VOL" =~ ^([0-9]|[1-9][0-9]|100)$ ]]; then
  echo "TV_VOL must be 0..100." >&2
  exit 2
fi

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

find_bin() {
  local name="$1" cand
  for cand in "$(command -v "$name" 2>/dev/null || true)" "$HOME/.linuxbrew/bin/$name" "/home/linuxbrew/.linuxbrew/bin/$name" "/usr/bin/$name"; do
    if [ -n "$cand" ] && [ -x "$cand" ]; then
      printf '%s\n' "$cand"
      return 0
    fi
  done
  return 1
}

if [ -z "$ADB_BIN" ]; then
  ADB_BIN="$(find_bin adb || true)"
fi
if [ -z "$ADB_BIN" ]; then
  echo "adb not found. Install it with: brew install android-platform-tools" >&2
  exit 1
fi
if [ -z "$NODE_BIN" ]; then
  NODE_BIN="$(find_bin node || true)"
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

if [ -n "$TV_VOL" ]; then
  "$ADB_BIN" -s "$TARGET" shell cmd media_session volume --stream 3 --set "$TV_VOL" || true
  echo "TV volume set to $TV_VOL%."
fi

# Optional weather + sunset backlight (proven TCL Fire TV Picture menu sequence from RemoteTv).
if [ -n "$TV_LAT" ] && [ -n "$TV_LON" ] && [ -n "$NODE_BIN" ]; then
  if [[ "$TV_LAT" =~ ^-?[0-9]+(\.[0-9]+)?$ ]] && [[ "$TV_LON" =~ ^-?[0-9]+(\.[0-9]+)?$ ]]; then
    BRIGHT=$("$NODE_BIN" -e '
      (async () => {
        try {
          let data;
          if (process.env.WEATHER_JSON) {
            data = JSON.parse(process.env.WEATHER_JSON);
          } else {
            const url = `https://api.open-meteo.com/v1/forecast?latitude=${process.env.TV_LAT}&longitude=${process.env.TV_LON}&current=cloud_cover,is_day&daily=sunrise,sunset&timezone=auto&forecast_days=1`;
            const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
            if (!res.ok) process.exit(0);
            data = await res.json();
          }
          const isDay = Number(data?.current?.is_day);
          const cloud = Number(data?.current?.cloud_cover ?? 0);
          const nowIso = String(data?.current?.time || "");
          const sunsetIso = String(data?.daily?.sunset?.[0] || "");
          if (isDay === 0) { console.log("30 night"); return; }
          if (nowIso && sunsetIso) {
            const minsToSunset = (Date.parse(sunsetIso) - Date.parse(nowIso)) / 60000;
            if (Number.isFinite(minsToSunset) && minsToSunset <= 60) { console.log("55 evening"); return; }
          }
          if (cloud >= 65) { console.log("55 cloudy"); return; }
          console.log("reset sunny");
        } catch {
          // Offline or timeout: skip brightness cleanly.
        }
      })();
    ' TV_LAT="$TV_LAT" TV_LON="$TV_LON" WEATHER_JSON="$WEATHER_JSON" 2>/dev/null || true)

    MODE_VAL=$(printf '%s' "$BRIGHT" | awk '{print $1}')
    MODE_WHY=$(printf '%s' "$BRIGHT" | awk '{print $2}')

    if [ "$MODE_VAL" = "reset" ]; then
      "$SLEEP_BIN" 2
      "$ADB_BIN" -s "$TARGET" shell input keyevent 176
      "$SLEEP_BIN" 1
      "$ADB_BIN" -s "$TARGET" shell input keyevent 20 20 23
      "$SLEEP_BIN" 1
      "$ADB_BIN" -s "$TARGET" shell input keyevent 20 23 23 4 4 4
      echo "TV brightness: Reset ($MODE_WHY)."
    elif [[ "$MODE_VAL" =~ ^([0-9]|[1-9][0-9]|100)$ ]]; then
      "$SLEEP_BIN" 2
      "$ADB_BIN" -s "$TARGET" shell input keyevent 176
      "$SLEEP_BIN" 1
      "$ADB_BIN" -s "$TARGET" shell input keyevent 20 20 23
      "$SLEEP_BIN" 1
      # Send Down x2, Left x100, Right xMODE_VAL, Back x3 in 25-key chunks (proven on Fire OS 8).
      KEYS=(20 20)
      for ((i=0; i<100; i++)); do KEYS+=(21); done
      for ((i=0; i<MODE_VAL; i++)); do KEYS+=(22); done
      KEYS+=(4 4 4)
      for ((i=0; i<${#KEYS[@]}; i+=25)); do
        "$ADB_BIN" -s "$TARGET" shell input keyevent "${KEYS[@]:i:25}"
      done
      echo "TV brightness: $MODE_VAL ($MODE_WHY)."
    fi
  fi
fi
