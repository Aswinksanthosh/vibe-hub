# Install Vibe Hub on Bazzite

Run these in a terminal (Konsole), in the `vibe-hub` folder (`~/Documents/GitHub/vibe-hub`). Each step is safe to run again.

1. **Hub, starts at boot, desktop icon:** `bash linux/install.sh`
   - Makes the user service `vibehub.service` (normal rights, never root) and turns on linger so it starts even in Gaming Mode.
   - Also puts a **Vibe Hub** icon on the desktop and in the app menu (`linux/desktop-shortcut.sh`). One click opens the Hub on this laptop on this laptop itself (port 8800) with its own key: **no Tailscale and no phone needed**. `bash linux/desktop-shortcut.sh --remove` takes it away.
2. **Phone link:** open the Hub from the icon, then Settings > Phones (or run `node bin/pair.mjs` if that file exists in your copy).
3. **Instant replay (optional):**
   - `flatpak install --user -y flathub com.dec05eba.gpu_screen_recorder`
   - `bash linux/replay-service.sh` (recorder + controller shortcut, starts at boot; `--status`, `--doctor`, `--boot`, `--remove`)
   - `bash linux/replay-pad-access.sh` once in Konsole (it asks for your password): lets the controller shortcut read Steam's virtual keyboard only.
   - In Steam, set the back buttons to keys: F7 = 30 sec, F5 = 60 sec, F8 = 5 min, F6 = 10 min.
4. **Steam clips to one folder (optional):** `bash linux/auto-export-clips.sh`

The Hub's **Record** tab turns the recorder on and off, sets 5 or 10 minutes of memory and saves clips. Untested on a real Bazzite unless a note in `context.md` says it was.
