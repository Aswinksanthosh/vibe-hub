#!/usr/bin/env bash
# Bazzite: instant replay that runs by itself, also in Gaming Mode. Uses the free app GPU Screen Recorder (Flatpak) as a
# background service that keeps the last 10 minutes; "linux/replay-save.sh" (the Hub's Save replay button) saves them as one .mp4.
#   bash linux/replay-service.sh            install and start
#   bash linux/replay-service.sh --status   is it running, and the last lines it printed
#   bash linux/replay-service.sh --doctor   print everything needed to see why it does not record (no secrets)
#   bash linux/replay-service.sh --boot     make everything start at boot (even before anyone logs in) and show what is on
#   bash linux/replay-service.sh --remove   turn it off (your .mp4 files stay)
# No password needed. It touches only: ~/.config/systemd/user/vibehub-replay.service and vibehub-replay-pad.service (the controller shortcut, see replay-pad.py), one Flatpak permission (the Videos folder)
# for GPU Screen Recorder, and the folder ~/Videos/Clips. Install the app first: flatpak install --user -y flathub com.dec05eba.gpu_screen_recorder
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP="com.dec05eba.gpu_screen_recorder"
UD="${UD:-$HOME/.config/systemd/user}"
OUT="${OUT_DIR:-$HOME/Videos/Clips}"
SERVICE_TEXT="[Unit]
Description=Vibe Hub: instant replay (keeps the last 5 or 10 minutes of the screen)

[Service]
# 5 minutes by default; the Hub's Record tab (linux/replay-length.sh) writes 5 or 10 minutes into the file below
Environment=REPLAY_SECS=300 REPLAY_Q=high
EnvironmentFile=-%h/.config/vibehub/replay.env
ExecStart=/usr/bin/bash $HERE/replay-run.sh -w screen -f 30 -a default_output -c mp4 -k h264 -q \${REPLAY_Q} -r \${REPLAY_SECS} -o $OUT
Restart=on-failure
RestartSec=20

[Install]
WantedBy=default.target
"
PAD_TEXT="[Unit]
Description=Vibe Hub: controller shortcut for the instant replay (hold Select + R3 or L3)

[Service]
ExecStart=/usr/bin/python3 $HERE/replay-pad.py
Restart=always
RestartSec=10

[Install]
WantedBy=default.target
"
case "${1:-install}" in
  --status)
    systemctl --user is-enabled vibehub-replay.service 2>&1 || true
    systemctl --user is-active vibehub-replay.service vibehub-replay-pad.service 2>&1 || true
    journalctl --user -u vibehub-replay.service -u vibehub-replay-pad.service --no-pager -n 8 2>/dev/null | cut -c1-170 || true
    ;;
  --doctor)
    echo "== app"; flatpak info "$APP" 2>&1 | head -3 | cut -c1-120
    echo "== folder permission"; flatpak override --user --show "$APP" 2>&1 | head -5
    echo "== service"; systemctl --user is-enabled vibehub-replay.service 2>&1 || true; systemctl --user is-active vibehub-replay.service 2>&1 || true
    echo "== controller shortcut"; systemctl --user is-active vibehub-replay-pad.service 2>&1 || true
    journalctl --user -u vibehub-replay-pad.service --no-pager -n 40 2>/dev/null | grep -v "Permission denied" | tail -6 | cut -c1-170
    echo "linger (starts at boot): $(loginctl show-user "$USER" -p Linger 2>/dev/null || echo unknown)"; echo "input group: $(id -nG | tr ' ' '\n' | grep -x input || echo NO)"
    echo "== recorder process"; pgrep -ax gpu-screen-reco 2>&1 | cut -c1-170 | head -3 || echo "not running"
    echo "== last lines it printed"; journalctl --user -u vibehub-replay.service --no-pager -n 15 2>/dev/null | cut -c1-170
    echo "== newest replay files"; ls -lt --time-style=+%F_%T "$OUT" 2>/dev/null | head -4 | cut -c1-150
    echo "== session"; echo "${XDG_CURRENT_DESKTOP:-?} ${XDG_SESSION_TYPE:-?}"
    ;;
  --boot)
    # 'linger' lets this user's services start at boot instead of only after a login (works in Gaming Mode too)
    loginctl enable-linger "$USER" 2>&1 || echo "Could not turn on linger without a password. In Konsole run: sudo loginctl enable-linger $USER"
    echo "linger: $(loginctl show-user "$USER" -p Linger 2>/dev/null || echo unknown)"
    for u in vibehub.service vibehub-replay.service vibehub-replay-pad.service vibehub-clip-export.timer resilio-sync.service; do
      if systemctl --user cat "$u" >/dev/null 2>&1; then
        systemctl --user enable "$u" >/dev/null 2>&1 || true
        printf '%-34s enabled=%s active=%s\n' "$u" "$(systemctl --user is-enabled "$u" 2>&1 | head -1)" "$(systemctl --user is-active "$u" 2>&1 | head -1)"
      else
        printf '%-34s not installed\n' "$u"
      fi
    done
    ;;
  --remove)
    systemctl --user disable --now vibehub-replay.service vibehub-replay-pad.service 2>/dev/null || true
    rm -f "$UD/vibehub-replay.service" "$UD/vibehub-replay-pad.service"
    systemctl --user daemon-reload
    echo "Off. Your .mp4 files stay."
    ;;
  install|"")
    if ! flatpak info "$APP" >/dev/null 2>&1; then
      echo "GPU Screen Recorder is not installed. Run: flatpak install --user -y flathub $APP" >&2
      exit 1
    fi
    mkdir -p "$OUT" "$UD"
    loginctl enable-linger "$USER" >/dev/null 2>&1 || true   # so it also starts at boot, not only after a login
    flatpak override --user --filesystem=xdg-videos "$APP"
    printf '%s' "$SERVICE_TEXT" > "$UD/vibehub-replay.service"
    systemctl --user daemon-reload
    printf '%s' "$PAD_TEXT" > "$UD/vibehub-replay-pad.service"
    systemctl --user daemon-reload
    systemctl --user enable vibehub-replay.service vibehub-replay-pad.service
    # restart (not only start) so a running recorder picks up new settings after an update
    systemctl --user restart vibehub-replay.service vibehub-replay-pad.service
    echo "On. It keeps the last 5 minutes (switch to 10 in the Hub's Record tab). Save them with the Hub's Save replay button. Check: bash linux/replay-service.sh --status"
    ;;
  *) echo "Unknown option. Use --status, --doctor, --boot or --remove." >&2; exit 2 ;;
esac
