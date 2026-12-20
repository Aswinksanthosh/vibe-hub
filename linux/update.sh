#!/usr/bin/env bash
# Updates Vibe Hub on Bazzite (Linux): pulls the newest code and restarts the Hub. Nothing else is touched.
# Run it from anywhere:   bash ~/Documents/GitHub/vibe-hub/linux/update.sh
# (The same thing is the update button at the top of the Hub page.) It never overwrites your own unsaved changes: if git cannot update cleanly it stops.
set -euo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$DIR"
echo "Updating Vibe Hub in $DIR ..."
git pull --ff-only
if systemctl --user cat vibehub.service >/dev/null 2>&1; then
  systemctl --user restart vibehub.service
  echo "Done. The Hub restarted; reload the page in about 15 seconds."
else
  echo "Updated. The Hub is not set up as a service yet (bash linux/install.sh), so start it yourself:  node bin/hub.mjs"
fi
