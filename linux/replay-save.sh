#!/usr/bin/env bash
# Bazzite: save the instant replay (the last 5 minutes kept by vibehub-replay.service) as one .mp4 in ~/Videos/Clips.
# Optional length in seconds: only 30, 60, 300 or 600 (the whole 10 minute buffer) are accepted; anything else is refused.
# The program name and the folder are fixed here. Prints one line, e.g. "Saved Replay_....mp4".
set -euo pipefail
OUT="${OUT_DIR:-$HOME/Videos/Clips}"
PGREP="${PGREP:-pgrep}"; PKILL="${PKILL:-pkill}"
# GPU Screen Recorder saves "the last N seconds" when it gets a real-time signal: 34+2 = 30 s, 34+3 = 60 s, 34+4 = 5 min (from its docs, from memory: unverified);
# plain SIGUSR1 saves the whole buffer (10 minutes).
case "${1:-600}" in
  30)  SIG="-$((34 + 2))" ;;
  60)  SIG="-$((34 + 3))" ;;
  300) SIG="-$((34 + 4))" ;;
  600) SIG="-USR1" ;;
  *) echo "Only 30, 60, 300 or 600 seconds can be saved." >&2; exit 2 ;;
esac
if [ -f "${CONF_DIR:-$HOME/.config/vibehub}/recording" ]; then
  echo "A normal recording is running. Stop it first (it is already saving everything)." >&2
  exit 1
fi
PROC="gpu-screen-reco"   # the program's name as Linux shows it (cut to 15 letters)
if ! "$PGREP" -x "$PROC" >/dev/null 2>&1; then
  echo "Instant replay is not running. Turn it on once: bash linux/replay-service.sh" >&2
  exit 1
fi
START="$(date +%s)"
"$PKILL" "$SIG" -x "$PROC"
for _ in $(seq 1 20); do
  sleep 0.5
  f="$(find "$OUT" -maxdepth 1 -type f -name '*.mp4' -newermt "@$START" 2>/dev/null | head -1)"
  if [ -n "$f" ]; then echo "Saved $(basename "$f")"; exit 0; fi
done
echo "Asked the recorder to save, but no new .mp4 showed up in $OUT within 10 seconds. Run: bash linux/replay-service.sh --doctor" >&2
exit 1
