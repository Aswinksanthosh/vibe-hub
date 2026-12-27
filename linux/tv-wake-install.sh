#!/usr/bin/env bash
# Install a systemd user service on Bazzite that wakes your TV, switches to HDMI 1-4,
# sets TV volume (0-100), and optionally adjusts backlight from weather + sunset when HDMI is connected.
# Usage:
#   bash linux/tv-wake-install.sh <TV_IP> [HDMI 1-4, default 3] [VOL 0-100, default 30] [LAT] [LON]
#   bash linux/tv-wake-install.sh --status | --test | --remove
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
WAKE_SCRIPT="$HERE/tv-wake.sh"
CONF_DIR="${CONF_DIR:-$HOME/.config/vibehub}"
ENV_FILE="$CONF_DIR/tv-wake.env"
UNIT_DIR="${UNIT_DIR:-$HOME/.config/systemd/user}"
UNIT_NAME="vibehub-tv-wake.service"
UNIT_FILE="$UNIT_DIR/$UNIT_NAME"
SYSTEMCTL="${SYSTEMCTL:-systemctl}"

case "${1:-}" in
  --status)
    [ -f "$ENV_FILE" ] && echo "Config: $ENV_FILE (present)" || echo "Config: missing"
    "$SYSTEMCTL" --user status "$UNIT_NAME" --no-pager || true
    exit 0
    ;;
  --test)
    exec bash "$WAKE_SCRIPT" --force
    ;;
  --remove)
    "$SYSTEMCTL" --user disable --now "$UNIT_NAME" 2>/dev/null || true
    rm -f "$UNIT_FILE" "$ENV_FILE"
    "$SYSTEMCTL" --user daemon-reload || true
    echo "Removed $UNIT_NAME and $ENV_FILE."
    exit 0
    ;;
  ""|-h|--help)
    echo "Usage: bash linux/tv-wake-install.sh <TV_IP> [HDMI 1-4] [VOL 0-100] [LAT] [LON]"
    echo "       bash linux/tv-wake-install.sh --status | --test | --remove"
    exit 2
    ;;
esac

TV_IP="$1"
TV_HDMI="${2:-3}"
TV_VOL="${3:-30}"
TV_LAT="${4:-}"
TV_LON="${5:-}"

if ! [[ "$TV_IP" =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}$ ]]; then
  echo "Invalid IPv4 address: $TV_IP" >&2
  exit 2
fi
if ! [[ "$TV_HDMI" =~ ^[1-4]$ ]]; then
  echo "HDMI port must be 1, 2, 3 or 4." >&2
  exit 2
fi
if [ -n "$TV_VOL" ] && ! [[ "$TV_VOL" =~ ^([0-9]|[1-9][0-9]|100)$ ]]; then
  echo "Volume must be 0..100." >&2
  exit 2
fi
if [ -n "$TV_LAT" ] || [ -n "$TV_LON" ]; then
  if ! [[ "$TV_LAT" =~ ^-?[0-9]+(\.[0-9]+)?$ ]] || ! [[ "$TV_LON" =~ ^-?[0-9]+(\.[0-9]+)?$ ]]; then
    echo "Latitude and longitude must be numbers (e.g. 45.42 -75.70)." >&2
    exit 2
  fi
fi

mkdir -p "$CONF_DIR" "$UNIT_DIR"
{
  printf 'TV_IP=%s\n' "$TV_IP"
  printf 'TV_HDMI=%s\n' "$TV_HDMI"
  [ -n "$TV_VOL" ] && printf 'TV_VOL=%s\n' "$TV_VOL"
  [ -n "$TV_LAT" ] && printf 'TV_LAT=%s\n' "$TV_LAT"
  [ -n "$TV_LON" ] && printf 'TV_LON=%s\n' "$TV_LON"
} > "$ENV_FILE"
chmod 600 "$ENV_FILE"

cat > "$UNIT_FILE" <<EOF
[Unit]
Description=Vibe Hub: wake TV, switch to HDMI $TV_HDMI, set volume and weather brightness
After=network-online.target
Wants=network-online.target

[Service]
Type=oneshot
ExecStart=/usr/bin/env bash "$WAKE_SCRIPT"

[Install]
WantedBy=default.target
EOF

"$SYSTEMCTL" --user daemon-reload
"$SYSTEMCTL" --user enable "$UNIT_NAME"
echo "Installed $UNIT_NAME (HDMI $TV_HDMI, vol ${TV_VOL:-unchanged}, weather ${TV_LAT:+on}${TV_LAT:-off})."
echo "Test now with: bash linux/tv-wake-install.sh --test"
