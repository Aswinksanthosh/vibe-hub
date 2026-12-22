#!/usr/bin/env bash
# Bazzite: save the instant replay (the last 5 minutes kept by vibehub-replay.service) as one .mp4 in ~/Videos/Clips.
# No input from the phone: the program name and the folder are fixed here. Prints one line, e.g. "Saved Replay_....mp4".
set -euo pipefail
OUT="${OUT_DIR:-$HOME/Videos/Clips}"
PGREP="${PGREP:-pgrep}"; PKILL="${PKILL:-pkill}"
PROC="gpu-screen-reco"   # the program's name as Linux shows it (cut to 15 letters)
if ! "$PGREP" -x "$PROC" >/dev/null 2>&1; then
  echo "Instant replay is not running. Turn it on once: bash linux/replay-service.sh" >&2
  exit 1
fi
START="$(date +%s)"
"$PKILL" -USR1 -x "$PROC"
for _ in $(seq 1 20); do
  sleep 0.5
  f="$(find "$OUT" -maxdepth 1 -type f -name '*.mp4' -newermt "@$START" 2>/dev/null | head -1)"
  if [ -n "$f" ]; then echo "Saved $(basename "$f")"; exit 0; fi
done
echo "Asked the recorder to save, but no new .mp4 showed up in $OUT within 10 seconds. Run: bash linux/replay-service.sh --doctor" >&2
exit 1
