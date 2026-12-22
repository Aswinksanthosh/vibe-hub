#!/usr/bin/env bash
# Bazzite: let the controller shortcut READ Steam's virtual controller/keyboard (nothing else). Run it in Konsole (it asks for your password once).
#   bash linux/replay-pad-access.sh          install the rule
#   bash linux/replay-pad-access.sh --remove  take it away
# It writes ONE file: /etc/udev/rules.d/70-vibehub-replay-pad.rules. The rule gives the person logged in at this PC read access to
# the input devices named "Valve Software Steam Controller" and "Microsoft X-Box 360 pad" only (not your real keyboard, so it cannot see what you type).
set -euo pipefail
RULE=/etc/udev/rules.d/70-vibehub-replay-pad.rules
if [ "${1:-}" = "--remove" ]; then
  sudo rm -f "$RULE"; sudo udevadm control --reload; echo "Removed."; exit 0
fi
sudo tee "$RULE" >/dev/null <<'RULES'
# Vibe Hub: the instant-replay controller shortcut may read Steam's virtual keyboard and pad.
SUBSYSTEM=="input", KERNEL=="event*", ATTRS{name}=="Valve Software Steam Controller", TAG+="uaccess"
SUBSYSTEM=="input", KERNEL=="event*", ATTRS{name}=="Microsoft X-Box 360 pad*", TAG+="uaccess"
RULES
sudo udevadm control --reload
sudo udevadm trigger --subsystem-match=input --action=change
sleep 1
systemctl --user restart vibehub-replay-pad.service 2>/dev/null || true
sleep 2
journalctl --user -u vibehub-replay-pad.service --no-pager -n 4 | cut -c1-150
echo "Done. Now press L5 in a game. If the lines above still say 'Permission denied' for event22, restart the PC once."
