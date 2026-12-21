#!/usr/bin/env bash
# Bazzite: turn every Steam clip (a folder of video pieces) into ONE normal .mp4 file in ONE folder, so a phone sync / Google Photos backup of that
# single folder just works. Runs by itself every couple of minutes (see linux/auto-export-clips.sh). Safe to run by hand any time.
#   - reads:  ~/.local/share/Steam/userdata/<id>/gamerecordings/clips/clip_<game number>_<date>_<time>/   (each one is deleted ONLY after its .mp4 is complete; KEEP_ORIGINALS=1 keeps them)
#   - writes: ~/Videos/Clips/<Game name>_<date>_<time>.mp4   (only once per clip: a clip you delete is NOT made again)
# It skips a clip that changed in the last 45 seconds (Steam may still be writing it), glues the pieces with `cat` and joins video and audio
# with `ffmpeg -c copy` (no re-encoding: fast, no quality loss). A clip that fails is remembered in OUT/.failed and not tried again every time.
# The folders and the ffmpeg name can be replaced with environment variables (only the tests do that). Untested on a real Bazzite.
set -u
OUT="${OUT_DIR:-$HOME/Videos/Clips}"
APPS="${STEAMAPPS_DIR:-$HOME/.local/share/Steam/steamapps}"
MIN_AGE="${MIN_AGE_SECS:-45}"
FFMPEG="${FFMPEG:-ffmpeg}"
# A list of clips already exported lives OUTSIDE the synced folder: when you delete a .mp4 (on the phone or the laptop) it must not come back.
DONE="${DONE_DIR:-${XDG_STATE_HOME:-$HOME/.local/state}/vibehub/clips-done}"
case "$MIN_AGE" in ''|*[!0-9]*) MIN_AGE=45 ;; esac
if [ -n "${CLIPS_DIR:-}" ]; then CLIP_ROOTS=("$CLIPS_DIR"); else CLIP_ROOTS=("$HOME"/.local/share/Steam/userdata/*/gamerecordings/clips); fi

command -v "$FFMPEG" >/dev/null 2>&1 || { echo "export-clips: ffmpeg not found" >&2; exit 0; }
mkdir -p "$OUT" "$OUT/.failed" "$DONE" || exit 0
# one run at a time
if command -v flock >/dev/null 2>&1; then exec 9>"$OUT/.lock"; flock -n 9 || exit 0; fi

game_name() { # $1 = game number; the name Steam knows, else "Game_<number>"; only safe characters
  local n=""
  [ -r "$APPS/appmanifest_$1.acf" ] && n="$(sed -n 's/^[[:space:]]*"name"[[:space:]]*"\(.*\)".*/\1/p' "$APPS/appmanifest_$1.acf" | head -1)"
  [ -n "$n" ] || n="Game_$1"
  printf '%s' "$n" | tr -c 'A-Za-z0-9._-' '_' | cut -c1-50
}

made=0
for root in "${CLIP_ROOTS[@]}"; do
  [ -d "$root" ] || continue
  for d in "$root"/clip_*; do
    [ -d "$d" ] || continue
    base="$(basename "$d")"
    IFS=_ read -r _ appid cdate ctime extra <<<"$base"
    case "$appid$cdate$ctime" in ''|*[!0-9]*) continue ;; esac
    [ -z "${extra:-}" ] || continue
    out="$OUT/$(game_name "$appid")_${cdate}_${ctime}.mp4"
    [ -e "$out" ] && { : > "$DONE/$base"; continue; }
    [ -e "$DONE/$base" ] && continue
    # a clip that failed is tried again after 20 minutes (it may have been unfinished), not forever
    [ -e "$OUT/.failed/$base" ] && [ -z "$(find "$OUT/.failed/$base" -mmin +20 2>/dev/null)" ] && continue
    newest="$(find "$d" -type f -printf '%T@\n' 2>/dev/null | sort -n | tail -1)"
    [ -n "$newest" ] || continue
    [ $(( $(date +%s) - ${newest%.*} )) -ge "$MIN_AGE" ] || continue
    sess="$(ls -d "$d"/video/bg_* 2>/dev/null | head -1)"
    [ -n "$sess" ] || { : > "$OUT/.failed/$base"; continue; }
    tmp="$(mktemp -d)" || continue
    args=()
    for init in "$sess"/init-stream*.m4s; do
      [ -e "$init" ] || continue
      n="${init##*/init-stream}"; n="${n%.m4s}"
      cat "$init" "$sess"/chunk-stream"$n"-*.m4s > "$tmp/s$n.mp4" 2>/dev/null && args+=(-i "$tmp/s$n.mp4")
    done
    part="$OUT/.$base.part"
    if [ "${#args[@]}" -gt 0 ] && "$FFMPEG" -y -loglevel error "${args[@]}" -c copy -f mp4 "$part" && [ -s "$part" ]; then
      if mv "$part" "$out" && : > "$DONE/$base" && made=$((made + 1)); then
        echo "export-clips: $(basename "$out")"
        # The owner wants only the .mp4: the original Steam clip folder is deleted AFTER the .mp4 is complete (set KEEP_ORIGINALS=1 to keep them).
        # Only that one folder (a plain folder named clip_<number>_<date>_<time> inside the clips folder, never a link) is removed.
        if [ "${KEEP_ORIGINALS:-0}" != "1" ] && [ -s "$out" ] && [ ! -L "$d" ]; then rm -rf -- "$d"; fi
      fi
    else
      rm -f "$part"; : > "$OUT/.failed/$base"; echo "export-clips: could not convert $base" >&2
    fi
    rm -rf "$tmp"
  done
done

# The long background recordings ("REC 4min 35sec" in Steam's Post-Game Summary) are the folders gamerecordings/video/bg_<game>_<time>.
# The owner wants only clips, so an OLD one is deleted too. A recording Steam is still writing is never touched: it must be idle for
# BG_IDLE_SECS (default 600 = 10 minutes). Clips are separate copies (their own folders), so deleting a recording does not hurt them.
BG_IDLE="${BG_IDLE_SECS:-600}"
case "$BG_IDLE" in ''|*[!0-9]*) BG_IDLE=600 ;; esac
if [ -n "${VIDEO_DIR:-}" ]; then VIDEO_ROOTS=("$VIDEO_DIR"); else VIDEO_ROOTS=("$HOME"/.local/share/Steam/userdata/*/gamerecordings/video); fi
if [ "${KEEP_ORIGINALS:-0}" != "1" ]; then
  for vroot in "${VIDEO_ROOTS[@]}"; do
    [ -d "$vroot" ] && [ ! -L "$vroot" ] || continue
    for b in "$vroot"/bg_*; do
      [ -d "$b" ] && [ ! -L "$b" ] || continue
      newest="$(find "$b" -type f -printf '%T@\n' 2>/dev/null | sort -n | tail -1)"
      [ -n "$newest" ] || newest="$(stat -c %Y "$b" 2>/dev/null)"
      [ -n "$newest" ] || continue
      [ $(( $(date +%s) - ${newest%.*} )) -ge "$BG_IDLE" ] || continue
      rm -rf -- "$b" && echo "export-clips: removed old recording $(basename "$b")"
    done
  done
fi
exit 0
