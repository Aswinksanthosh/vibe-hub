#!/usr/bin/env bash
# Bazzite: a normal screen recording from the phone, for videos longer than the instant replay keeps (called by the Hub's Record tab).
#   bash linux/record-run.sh start   pause the instant replay, then record the screen into ~/Videos/Clips/Recording_<date>.mp4
#   bash linux/record-run.sh stop    stop, finish the .mp4, and turn the instant replay back on if it was on
#   bash linux/record-run.sh restart cancel: delete what was recorded so far (nothing is saved) and start a new recording
# It stops by itself after the chosen time (2 hours unless changed), so a forgotten recording cannot fill the disk. Only "start", "stop" and "restart" are accepted; the program
# names, the folder and the options are fixed here. It uses the same helper as the replay (replay-run.sh), so it also works in Gaming Mode.
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
OUT="${OUT_DIR:-$HOME/Videos/Clips}"
CONF="${CONF_DIR:-$HOME/.config/vibehub}"
MARK="$CONF/recording"                 # "<start epoch> <1 if the replay was on, else 0>"
ENVF="$CONF/record.env"                # written by linux/record-settings.sh; every value is checked below, anything else falls back to the default
val() { sed -n "s/^$1=//p" "$ENVF" 2>/dev/null | head -1 || true; }
RES="$(val REC_RES)"; case "$RES" in screen|1080|720) ;; *) RES=screen ;; esac
FPS="$(val REC_FPS)"; case "$FPS" in 30|60) ;; *) FPS=30 ;; esac
LIM="$(val REC_LIMIT)"; case "$LIM" in 1800|3600|7200|14400) ;; *) LIM=7200 ;; esac
Q="$(val REC_Q)"; case "$Q" in medium|high|very_high) ;; *) Q=high ;; esac
SOUND="$(val REC_SOUND)"; case "$SOUND" in game|none) ;; *) SOUND=game ;; esac
LIMIT_SECS="${LIMIT_SECS:-$LIM}"       # 2 hours unless set in the Hub
human() { if [ "$1" -lt 3600 ]; then echo "$(( $1 / 60 )) minutes"; else echo "$(( $1 / 3600 )) hour(s)"; fi; }
PROC="gpu-screen-reco"                 # the program's name as Linux shows it (cut to 15 letters)
PGREP="${PGREP:-pgrep}"; PKILL="${PKILL:-pkill}"; SYSTEMCTL="${SYSTEMCTL:-systemctl}"; SYSTEMD_RUN="${SYSTEMD_RUN:-systemd-run}"
running() { "$PGREP" -x "$PROC" >/dev/null 2>&1; }
# stop the recorder cleanly (SIGINT lets it finish the .mp4) and wait until it is gone
halt() {
  "$PKILL" -INT -x "$PROC" 2>/dev/null || true
  for _ in $(seq 1 40); do running || return 0; sleep 0.5; done
  return 1
}
# begin <1 if the instant replay was on, else 0>: record into a new file; the marker keeps "<start epoch> <replay was on>" and the file's name
begin() {
  WAS="$1"
  FILE="$OUT/Recording_$(date +%Y-%m-%d_%H-%M-%S).mp4"
  printf '%s %s\n%s\n' "$(date +%s)" "$WAS" "${FILE##*/}" > "$MARK"
  ARGS=(-w screen -f "$FPS" -c mp4 -k h264 -q "$Q")
  [ "$RES" != screen ] && ARGS+=(-s "$([ "$RES" = 1080 ] && echo 1920x1080 || echo 1280x720)")
  [ "$SOUND" = game ] && ARGS+=(-a default_output)
  "$SYSTEMCTL" --user reset-failed vibehub-record.service 2>/dev/null || true
  "$SYSTEMD_RUN" --user --quiet --collect --unit=vibehub-record bash "$HERE/replay-run.sh" "${ARGS[@]}" -o "$FILE"
  sleep 2
  if ! running; then
    rm -f "$MARK"
    [ "$WAS" = 1 ] && "$SYSTEMCTL" --user start vibehub-replay.service 2>/dev/null || true
    echo "The recorder stopped right away. Run: bash linux/replay-service.sh --doctor" >&2
    return 1
  fi
  # the safety stop: a timer that sends the same "stop" after the limit
  "$SYSTEMD_RUN" --user --quiet --collect --unit=vibehub-record-limit --on-active="$LIMIT_SECS" bash "$HERE/record-run.sh" stop >/dev/null 2>&1 || true
}
mark_was() { head -1 "$MARK" 2>/dev/null | cut -d' ' -f2; }
case "${1:-}" in
  start)
    if [ -f "$MARK" ] && running; then echo "A recording is already running."; exit 0; fi
    mkdir -p "$OUT" "$CONF"
    WAS=0
    if running; then WAS=1; "$SYSTEMCTL" --user stop vibehub-replay.service 2>/dev/null || true; fi
    if running && ! halt; then echo "The instant replay would not stop, so the recording did not start." >&2; exit 1; fi
    begin "$WAS" || exit 1
    echo "Recording started. It stops by itself after $(human "$LIMIT_SECS")."
    ;;
  restart)
    # Cancel and restart: throw away what was recorded so far (nothing is saved) and start again with the same settings.
    if [ ! -f "$MARK" ]; then echo "No recording is running."; exit 1; fi
    WAS="$(mark_was)"; case "$WAS" in 0|1) ;; *) WAS=0 ;; esac
    OLD="$(sed -n 2p "$MARK" 2>/dev/null || true)"
    "$SYSTEMCTL" --user stop vibehub-record-limit.timer 2>/dev/null || true
    halt || { echo "The recorder did not stop in 20 seconds." >&2; exit 1; }
    # only a file this script made (Recording_<date>.mp4, no folders) is deleted
    case "$OLD" in Recording_*.mp4) case "$OLD" in */*) ;; *) rm -f -- "$OUT/$OLD" ;; esac ;; esac
    rm -f "$MARK"
    begin "$WAS" || exit 1
    echo "Cancelled. The old part is deleted and a new recording started. It stops by itself after $(human "$LIMIT_SECS")."
    ;;
  stop)
    if [ ! -f "$MARK" ]; then echo "No recording is running."; exit 0; fi
    WAS="$(mark_was)"; case "$WAS" in 0|1) ;; *) WAS=0 ;; esac
    "$SYSTEMCTL" --user stop vibehub-record-limit.timer 2>/dev/null || true
    halt || { echo "The recorder did not stop in 20 seconds." >&2; exit 1; }
    NEW="$(sed -n 2p "$MARK" 2>/dev/null || true)"
    rm -f "$MARK"
    [ -n "$NEW" ] || NEW="$(find "$OUT" -maxdepth 1 -type f -name 'Recording_*.mp4' -printf '%T@ %f\n' 2>/dev/null | sort -n | tail -1 | cut -d' ' -f2-)"
    [ "$WAS" = 1 ] && "$SYSTEMCTL" --user start vibehub-replay.service 2>/dev/null || true
    if [ "$WAS" = 1 ]; then echo "Saved ${NEW:-the recording}. The instant replay is back on."; else echo "Saved ${NEW:-the recording}."; fi
    ;;
  *) echo "Use: start, stop or restart." >&2; exit 2 ;;
esac
