#!/usr/bin/env bash
# Bazzite: save the last N seconds (default 300) of the game Steam is recording RIGHT NOW as one .mp4 in ~/Videos/Clips, with no controller
# button. Steam records the whole session in small pieces (gamerecordings/video/bg_<game>_<date>_<time>/); this cuts the newest pieces,
# glues them with `cat` and joins video and audio with `ffmpeg -c copy` (no re-encoding). Nothing is deleted and nothing is changed in Steam.
# Used by the "Save last 2 minutes" button on the PC page (the hub runs this script with a FIXED number, never text from the phone).
# The folders and tool names can be replaced with environment variables (only the tests do that). Untested on a real Bazzite.
set -u
SECS="${1:-300}"
case "$SECS" in ''|*[!0-9]*) SECS=300 ;; esac
[ "$SECS" -ge 10 ] && [ "$SECS" -le 600 ] || SECS=300
OUT="${OUT_DIR:-$HOME/Videos/Clips}"
APPS="${STEAMAPPS_DIR:-$HOME/.local/share/Steam/steamapps}"
FFMPEG="${FFMPEG:-ffmpeg}"
FFPROBE="${FFPROBE:-ffprobe}"
if [ -n "${VIDEO_DIR:-}" ]; then ROOTS=("$VIDEO_DIR"); else ROOTS=("$HOME"/.local/share/Steam/userdata/*/gamerecordings/video); fi

command -v "$FFMPEG" >/dev/null 2>&1 || { echo "ffmpeg is not installed." >&2; exit 1; }
mkdir -p "$OUT" || { echo "Could not make $OUT." >&2; exit 1; }

# the recording that was written to most recently
best=""; bestt=0
for root in "${ROOTS[@]}"; do
  for b in "$root"/bg_*; do
    [ -d "$b" ] && [ ! -L "$b" ] || continue
    t="$(find "$b" -type f -printf '%T@\n' 2>/dev/null | sort -n | tail -1)"; t="${t%.*}"
    [ -n "$t" ] && [ "$t" -gt "$bestt" ] && { best="$b"; bestt="$t"; }
  done
done
[ -n "$best" ] || { echo "No game recording found. Is a game running with Steam recording on?" >&2; exit 1; }
[ $(( $(date +%s) - bestt )) -le 120 ] || { echo "The newest recording stopped more than 2 minutes ago, so no game is being recorded now." >&2; exit 1; }

# the newest finished piece (a piece written in the last 4 seconds may be unfinished)
last=""
for f in $(ls "$best"/chunk-stream0-*.m4s 2>/dev/null | sort -r | head -3); do
  if [ $(( $(date +%s) - $(stat -c %Y "$f") )) -ge 4 ]; then last="$f"; break; fi
done
[ -n "$last" ] || { echo "The recording has no finished pieces yet. Try again in a few seconds." >&2; exit 1; }
n="${last##*chunk-stream0-}"; n="${n%.m4s}"; n=$((10#$n))
# how long is one piece (seconds)? fallback 3
dur="$("$FFPROBE" -v error -show_entries format=duration -of csv=p=0 "$last" 2>/dev/null | head -1)"
dur="${dur%%.*}"; case "$dur" in ''|*[!0-9]*|0) dur=3 ;; esac
count=$(( (SECS + dur - 1) / dur ))
first=$(( n - count + 1 )); [ "$first" -ge 0 ] || first=0

tmp="$(mktemp -d)" || exit 1
trap 'rm -rf "$tmp"' EXIT
args=()
for init in "$best"/init-stream*.m4s; do
  [ -e "$init" ] || continue
  s="${init##*/init-stream}"; s="${s%.m4s}"
  files=("$init")
  i=$first
  while [ "$i" -le "$n" ]; do
    c="$(printf '%s/chunk-stream%s-%05d.m4s' "$best" "$s" "$i")"
    [ -e "$c" ] && files+=("$c")
    i=$((i + 1))
  done
  cat "${files[@]}" > "$tmp/s$s.mp4" 2>/dev/null && args+=(-i "$tmp/s$s.mp4")
done
[ "${#args[@]}" -gt 0 ] || { echo "The recording pieces could not be read." >&2; exit 1; }

base="$(basename "$best")"; appid="${base#bg_}"; appid="${appid%%_*}"
name=""
[ -r "$APPS/appmanifest_$appid.acf" ] && name="$(sed -n 's/^[[:space:]]*"name"[[:space:]]*"\(.*\)".*/\1/p' "$APPS/appmanifest_$appid.acf" | head -1)"
[ -n "$name" ] || name="Game_$appid"
name="$(printf '%s' "$name" | tr -c 'A-Za-z0-9._-' '_' | cut -c1-50)"
out="$OUT/${name}_$(date +%Y%m%d_%H%M%S)_last${SECS}s.mp4"
part="$OUT/.save-last.part"
if "$FFMPEG" -y -loglevel error "${args[@]}" -c copy -f mp4 "$part" && [ -s "$part" ]; then
  mv "$part" "$out" && echo "Saved $(basename "$out") (the last ${SECS} seconds)." && exit 0
fi
rm -f "$part"; echo "Could not make the clip." >&2; exit 1
