#!/usr/bin/env bash
# Bazzite: how long the instant replay keeps, 5 or 10 minutes (called by the Hub's Record tab). A longer buffer uses more RAM, so
# 10 minutes also lowers the quality one step. Only 300 or 600 is accepted. The recorder restarts, so its buffer is empty for a moment.
set -euo pipefail
case "${1:-}" in
  300) Q=high ;;
  600) Q=medium ;;
  *) echo "Choose 300 (5 min) or 600 (10 min)." >&2; exit 2 ;;
esac
DIR="${CONF_DIR:-$HOME/.config/vibehub}"
mkdir -p "$DIR"
printf 'REPLAY_SECS=%s\nREPLAY_Q=%s\n' "$1" "$Q" > "$DIR/replay.env"
"${SYSTEMCTL:-systemctl}" --user restart vibehub-replay.service
echo "Replay now keeps $(( $1 / 60 )) minutes. The recorder restarted, so it starts empty."
