#!/usr/bin/env bash
# Bazzite: save the video settings for the normal recording (called by the Hub's Record tab). Exactly five words, each from a fixed list:
#   bash linux/record-settings.sh <screen|1080|720> <30|60> <1800|3600|7200|14400> <medium|high|very_high> <game|none>
# They are only written to ~/.config/vibehub/record.env, which linux/record-run.sh reads when a recording starts.
set -euo pipefail
case "${1:-}" in screen|1080|720) ;; *) echo "Resolution must be screen, 1080 or 720." >&2; exit 2 ;; esac
case "${2:-}" in 30|60) ;; *) echo "FPS must be 30 or 60." >&2; exit 2 ;; esac
case "${3:-}" in 1800|3600|7200|14400) ;; *) echo "Length must be 30 min, 1, 2 or 4 hours." >&2; exit 2 ;; esac
case "${4:-}" in medium|high|very_high) ;; *) echo "Quality must be medium, high or very_high." >&2; exit 2 ;; esac
case "${5:-}" in game|none) ;; *) echo "Sound must be game or none." >&2; exit 2 ;; esac
DIR="${CONF_DIR:-$HOME/.config/vibehub}"
mkdir -p "$DIR"
printf 'REC_RES=%s\nREC_FPS=%s\nREC_LIMIT=%s\nREC_Q=%s\nREC_SOUND=%s\n' "$1" "$2" "$3" "$4" "$5" > "$DIR/record.env"
echo "Saved. The next recording uses these settings."
