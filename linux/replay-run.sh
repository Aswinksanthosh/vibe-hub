#!/usr/bin/env bash
# Runs GPU Screen Recorder on whichever screen is up right now: the KDE desktop (socket wayland-0) or Steam's Gaming Mode (socket
# gamescope-0, plus its X display). In Gaming Mode there is no wayland-0, which made the recorder quit at once ("failed to connect to the
# Wayland server"). Used by vibehub-replay.service; everything after the script name goes to the recorder unchanged.
set -u
APP="com.dec05eba.gpu_screen_recorder"
RT="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"
PICK=""
for s in wayland-0 gamescope-0; do
  if [ -S "$RT/$s" ]; then PICK="$s"; break; fi
done
if [ -z "$PICK" ]; then
  for s in "$RT"/wayland-* "$RT"/gamescope-*; do
    if [ -S "$s" ]; then PICK="${s##*/}"; break; fi
  done
fi
if [ -n "$PICK" ]; then export WAYLAND_DISPLAY="$PICK"; fi
if [ -z "${DISPLAY:-}" ]; then
  for x in "${X11_DIR:-/tmp/.X11-unix}"/X*; do
    if [ -S "$x" ]; then export DISPLAY=":${x##*/X}"; break; fi
  done
fi
echo "recorder screen: wayland=${PICK:-none} x11=${DISPLAY:-none}" >&2
exec "${FLATPAK:-/usr/bin/flatpak}" run --command=gpu-screen-recorder "$APP" "$@"
