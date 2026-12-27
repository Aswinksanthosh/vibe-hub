#!/usr/bin/env bash
# Install a systemd user service on Bazzite that wakes your TV and switches to HDMI 1-4
# whenever the laptop boots with the HDMI cable connected.
# Usage:
#   bash linux/tv-wake-install.sh <TV_IP> [HDMI_PORT 1-4, default 3]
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
    echo "Usage: bash linux/tv-wake-install.sh <TV_IP> [1-4]"
    echo "       bash linux/tv-wake-install.sh --status | --test | --remove"
    exit 2
    ;;
esac

TV_IP="$1"
TV_HDMI="${2:-3}"

if ! [[ "$TV_IP" =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}$ ]]; then
  echo "Invalid IPv4 address: $TV_IP" >&2
  exit 2
fi
if ! [[ "$TV_HDMI" =~ ^[1-4]$ ]]; then
  echo "HDMI port must be 1, 2, 3 or 4." >&2
  exit 2
fi

mkdir -p "$CONF_DIR" "$UNIT_DIR"
printf 'TV_IP=%s\nTV_HDMI=%s\n' "$TV_IP" "$TV_HDMI" > "$ENV_FILE"
chmod 600 "$ENV_FILE"

cat > "$UNIT_FILE" <<EOF
[Unit]
Description=Vibe Hub: wake TV and switch to HDMI $TV_HDMI when HDMI cable is connected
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
echo "Installed $UNIT_NAME (HDMI $TV_HDMI). Test now with: bash linux/tv-wake-install.sh --test"
