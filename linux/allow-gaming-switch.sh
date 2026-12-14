#!/usr/bin/env bash
# One-time setup (Bazzite): lets the Vibe Hub stop and start Gaming Mode (the sddm login screen) without a password.
# It writes ONE polkit rule that allows ONLY "start" and "stop" of sddm.service, ONLY for your own user. Nothing else is allowed.
#   bash linux/allow-gaming-switch.sh            install the rule (asks for your password once)
#   bash linux/allow-gaming-switch.sh --print    only show the rule
#   bash linux/allow-gaming-switch.sh --remove   take the rule away again
# Untested on a real Bazzite from where it was written.
set -euo pipefail

RULE=/etc/polkit-1/rules.d/49-vibehub-gaming-mode.rules
NAME="$(id -un)"
case "$NAME" in ''|*[!a-z0-9_-]*|[0-9-]*) echo "Unusual user name '$NAME'; not writing a rule."; exit 1 ;; esac

TEXT="// Vibe Hub: lets the user '$NAME' start and stop the login screen (Steam Gaming Mode) without a password. Nothing else.
polkit.addRule(function (action, subject) {
  if (action.id == \"org.freedesktop.systemd1.manage-units\" &&
      action.lookup(\"unit\") == \"sddm.service\" &&
      (action.lookup(\"verb\") == \"start\" || action.lookup(\"verb\") == \"stop\") &&
      subject.user == \"$NAME\") {
    return polkit.Result.YES;
  }
});
"

case "${1:-}" in
  --print) printf '%s' "$TEXT" ;;
  --remove) sudo rm -f "$RULE" && echo "Rule removed." ;;
  *) printf '%s' "$TEXT" | sudo tee "$RULE" >/dev/null && sudo chmod 644 "$RULE" && echo "Done. The Hub can now stop and start Gaming Mode. Undo with:  bash linux/allow-gaming-switch.sh --remove" ;;
esac
