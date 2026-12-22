# vibe-hub

A page on your phone with **one Pull button per project**, so the laptop gets what you coded from your phone.

**Tutorial:** [set it up step by step](https://aswinksanthosh.github.io/Tutorials/#hub) (phone and laptop friendly). The Record tab's instant replay has its own guide: [instant replay](https://aswinksanthosh.github.io/Tutorials/#replay).

**Starting any AI chat (Claude, Gemini/Antigravity, others)?** Tell it to read `memory.md` (rules in `AGENTS.md`, the owner's private notes in `vault-01/memory.md`). Starting a brand-new project? Read `playbook/START.md`.

- Lists every Git project inside `Documents\GitHub` by itself (a new project shows up on its own).
- Each card: branch, last commit, "N new" when GitHub has something new, unsaved changes on the laptop, and a **Pull** button.
- **Pull all** at the top, **Refresh** asks GitHub what is new.
- Safe: it only runs `git pull --ff-only`. It can bring new commits in, but never overwrites or merges your own unsaved work; if there is a clash it shows the message and stops.
- Pulling `vibe-hub` itself restarts it automatically.
- Private: only your laptop and **Tailscale** can reach it, and only a paired phone (QR code) can use it. No accounts, no cloud, no npm packages.

## Restart everything (the button at the top)

One button: **pulls the newest code for every project, updates Remote PC, restarts the programs, then restarts the hub itself.** It runs on the laptop in the background and shows each step live (tick, cross, or dash); the page keeps watching while the hub restarts, and the last result stays readable afterwards.

1. `git pull --ff-only` in every project folder (never overwrites your own unsaved work; a project that cannot pull shows a cross and the rest carry on).
2. **Remote PC** runs from its own installed copy, not from the folder you pulled, so the hub runs **Remote PC's own updater** (the program behind its Update button; RemotePc itself is not changed). That updater restarts Remote PC, so it is not restarted twice. If its folder is not found or its updater fails, Remote PC is restarted the normal way instead.
3. **Remote TV** and **Vibe Edit** are restarted (they run straight from their project folders, so they pick up the new code).
4. **Vibe Hub** restarts last and comes back by itself.

Not touched: Tailscale, and the **admin helper** (only an administrator can restart it). If the pull brought new admin helper code, a note says to run `vibe-hub`'s Install.cmd once. Everything is unavailable for about half a minute, so it asks first.

### Per project: Restart and Update & restart

Each project card has **Pull** (update the code only). A project that runs as a background program (**Remote PC**, **Remote TV**, **Vibe Edit**, **Vibe Hub**) also has:

- **Restart**: restarts just that program (no pull).
- **Update & restart**: pulls just that project, then restarts just that program. For Remote PC the update uses its own updater (which restarts it); for Vibe Hub the page reloads when it comes back.

Both show their steps in the same progress panel at the top as "Restart everything". A project that is not a program (for example French-Notes) only has Pull.

## Services tab: restart the background programs

Shows a light for **Remote PC**, **Remote TV**, **Vibe Edit** and **Vibe Hub** (running / stopped / not installed) with a **Restart** (or **Start**) button each, and **Restart apps** for all three (the hub itself last, then it comes back by itself; the page waits and reconnects).

- Each program is a Windows scheduled task that starts hidden at sign-in. A restart stops the task, ends any leftover program, and starts the task again, then checks that its port answers.
- Tailscale is deliberately not on the list: it keeps running by itself and the hub never stops it.
- A phone can only send an id from a fixed list; the commands are built from constants. If a program uses another port, set `servicePorts` in the settings, e.g. `{ "remotepc": 8791 }`.
- Everything starts at **sign-in**, not at power-on. If the laptop is on but nobody signed in, nothing runs.

## Away tab: use the laptop from your phone while you are out

One button sets the laptop up for being closed in a bag; one button puts it all back.

- **Turn on Away mode** (pick 1 to 48 hours and how fast the screen turns off): closing the lid does nothing, the laptop never sleeps, the screen turns itself off, and Windows power mode becomes **Efficiency**. Each change is shown with a tick or a cross and the reason.
- **NVIDIA graphics card:** Away mode **leaves it on** by default. Tick *Also turn the NVIDIA card off while away* to switch it off for the trip (it comes back on at the end). A separate **NVIDIA graphics card** button on the same tab turns it on or off by hand, any time.
- **A setting that cannot be read is never changed** (it could not be put back). The row shows the reason instead of a bare "?".
- **Back home** puts every value back exactly as it was before (the old values are saved first, and tapping "on" again never overwrites them).
- **The timer ends it by itself.** Windows keeps these settings across restarts, so the plan is saved in `%USERPROFILE%\.vibehub\away.json`. If the laptop or the hub was off when the timer ran out, the **next start of the hub restores everything**; if there is still time left, it keeps going.
- The tab also shows the current lid action, sleep and screen times, power mode, NVIDIA state and battery.
- NVIDIA uses **RemotePc's own locked admin tasks** (`RemotePc-GPU-Off` / `-On`), so run RemotePc's `Admin-Setup.cmd` once. The task refuses to turn the card off if there is no other graphics adapter. RemotePc itself is not changed.
- If you turn the NVIDIA card off, **Whisper (speech to text) runs on the CPU**, which is slower, especially for Malayalam.
- Heads-up: a closed laptop in a bag can get hot. Use the shortest time you need. Away mode needs you to be signed in to Windows (the hub starts at sign-in).

## Open vibe-hub on the laptop itself (no QR code)

Double-click **Open-Hub.cmd**. It makes a fresh key labelled **This laptop** (the old one is forgotten, so there is only ever one), and opens `http://127.0.0.1:8800/?k=...` in the laptop's own browser. If vibe-hub is not running it says so. Forget the "This laptop" key any time in Settings, Phones.

## Away tab: Boot menu (rEFInd)

A card at the bottom of the Away tab turns the **rEFInd boot menu** on and off for a laptop that dual boots.

- **On** puts rEFInd first in the laptop's boot order (so the menu shows when it starts). **Off** takes it out of the boot order (Windows starts straight away). The Windows entry and the rEFInd entries themselves are never deleted, so "on" always works again.
- rEFInd is not signed, so it only starts with **Secure Boot off** in the BIOS. The button cannot change the BIOS, so **"on" is refused while Secure Boot is on** (or cannot be read). Turning it off is always allowed. Games with anti-cheat (for example Warzone) can need Secure Boot on: turn it back on in the BIOS when you want to play them.
- **Make Windows the default (menu waits 5 s)** button: edits only rEFInd's settings file on the EFI partition (`refind.conf`: `timeout 5` and `default_selection Microsoft`; a backup `refind.conf.vibehub-bak` is made once, old `timeout` / `default_selection` lines are commented out, and VibeHub's own block is rewritten each time). It works with Secure Boot on or off. If Windows is not picked by itself, the Windows entry in the rEFInd menu has a different name: tell the developer what it says.
- **Make Bazzite the default (menu waits 5 s)** button: the same, but `default_selection "Bazzite,Fedora"` (rEFInd takes the first entry whose title contains one of these words; if the wrong one starts, press the Windows button, or tell Claude the exact title shown in the rEFInd menu). It is a second locked task (`VibeHub-BootMenu-DefaultLinux`), so run **Boot-Setup.cmd** once more (it asks for administrator rights) before the button works.
- Needs the one-time setup: **Install.cmd** does it, or double-click **Boot-Setup.cmd** (asks for administrator rights; run it again after an update that adds a task). It makes four locked tasks (`VibeHub-BootMenu-Status`, `-On`, `-Off`, `-Default`), each running ONE fixed command. The phone only says "on" or "off"; no ID or text from the phone reaches a command. The tasks find the rEFInd entries by the file name `refind_x64.efi`, so nothing about your laptop is stored in the code.
- The tasks write their answer to `%ProgramData%\VibeHubBoot\boot.json` (normal users may only read it). Install.cmd uninstall removes the tasks and that folder.
- Untested on a real laptop: the Windows commands are only run against a pretend one (a Windows-only check parses the PowerShell in CI). Windows Update can change the boot order; the card always shows the real state.

## Console tab: run commands from the phone

Two modes, switched at the top of the tab. Pick a folder (a project, or the projects folder), type a command, tap **Run**, and watch the output live.

- **Normal:** runs as you, with normal rights. **No PIN.** (It is still only reachable from your paired phone over Tailscale. To switch the whole Console off, set `"console": false` in the settings.)
- **Admin:** full administrator rights with no popup on the laptop. You type the **admin PIN** and pick a timer (1, 2, 3, 5, 6, 12, 24 or 48 hours). It turns itself off when the time ends, or with **Turn off now**, and then it stops any command it started.
- **"Press Y" prompts:** while a command runs, a box (and quick **y / n / Enter** buttons) sends text to it, and **Stop** ends it. This is a pipe, not a real terminal: full-screen programs and password prompts do not work, so add flags like `--yes`.
- Commands are logged: normal ones in `%USERPROFILE%\.vibehub\hub.log`, admin ones (and PIN attempts, on/off) in `%USERPROFILE%\.vibehub\admin.log`.

### How admin mode is protected

- A small **admin helper** runs with administrator rights (a scheduled task with highest rights, started at sign-in, created by Install.cmd after you say yes once). It listens on `127.0.0.1` only and does **nothing** until the PIN arms it. The PIN is checked by the helper, not by the hub, so a program running as you cannot switch admin on without the PIN.
- The PIN (6 to 12 digits) is chosen when you run Install.cmd and stored only as a salted hash in `%ProgramData%\VibeHubAdmin`, a folder only administrators can read. It cannot be changed from the phone; run Install.cmd again to change it (Enter keeps the current one).
- **Five wrong PINs lock it for 15 minutes.** Arming gives the phone a random session token that every admin request must carry; arming again replaces it, so a second browser tab has to enter the PIN too.
- The state is in memory: restarting the helper or the laptop switches admin mode off. After a restart you must sign in to Windows, then arm it again from the phone.
- Be honest about the trade-off: while admin mode is on, anyone holding your unlocked phone **and** the PIN controls the laptop. Use the shortest timer you need.
- A Pull does not restart the admin helper (only an administrator can). To load new helper code, run Install.cmd again.

## Install (Windows)

1. Clone this repo into `Documents\GitHub` (where your other projects are). Do not move the folder later.
2. Double-click **Install.cmd**, say yes to the administrator question, and choose an **admin PIN** when it asks. It installs Node.js and Git if missing (winget), opens the Tailscale-only firewall port 8800, starts the hub hidden at every sign-in, and shows a **QR code**.
3. On the phone (Tailscale app signed in to the same account), scan the QR code, then use the browser menu **Add to Home screen**.

More phones: **Pair-Phone.cmd**. Remove everything: **Uninstall.cmd**. Run Install.cmd again to repair or restart.

## Install (Linux / Bazzite)

There is no one-click installer for Linux, and it has **not been tested on a real Bazzite from where it was written**. Only the core works there: Projects, Console (runs commands with `sh`), Diary App, PR Plan and the Projects board. Services, Away, Remote PC and admin mode are Windows-only and stay switched off.

1. Clone this repo into `~/Documents/GitHub` and install Node 20+ (on Bazzite: `brew install node`).
2. Sign Tailscale in (`sudo tailscale up`), so the phone can reach it.
3. Start it with `node bin/hub.mjs`, then pair the phone once with `node bin/pair.mjs "My phone"` (it prints a QR code and a link).
4. To start it at every boot (Desktop and Steam Gaming Mode): `bash linux/install.sh` (it also puts a **Vibe Hub** icon on the desktop: one click opens the Hub on this laptop, no Tailscale; the full list of steps is in `linux/INSTALL.md`) (a systemd **user** service plus linger; `--print` only shows it).
5. The Diary App, PR Plan and Projects board read the private vault: clone `vault-01` next to this folder, or set `diaryDir`, `prDir` or `vaultDir` in the Hub settings.

**Gaming Mode card** (Settings, only on Bazzite): **Laptop screen** stops Steam's Gaming Mode and starts the KDE desktop on the laptop screen; **TV** brings Gaming Mode back. It needs a one-time setup on the laptop's own keyboard (it asks for your password): `bash linux/allow-gaming-switch.sh` (`--print` to look first, `--remove` to undo). It writes one polkit rule (start and stop of exactly `sddm.service` and `vibehub-desktop.service`, for your user only) and one systemd unit that never starts at boot. If the desktop does not stay up, Gaming Mode is started again by itself.

**Screen by cable** (Bazzite): Gaming Mode always starts; the cable only picks the SCREEN. `bash linux/screen-by-cable.sh --print` shows what it would do (no password, changes nothing). `bash linux/screen-by-cable.sh` installs it (asks for your password once, in Konsole), `--status` shows the last boot, `--remove` takes it away. HDMI cable in at boot = it writes `/etc/environment.d/zz-vibehub-tv.conf` (`DRI_PRIME=1`, `OUTPUT_CONNECTOR=HDMI-A-1,eDP-1,*`) so Gaming Mode is on the TV; no cable = no file, so Gaming Mode is on the laptop screen as on a fresh Bazzite. Changed 2026-12-20; the laptop-screen half is tested on the real laptop, the cable-in half after this change is not yet.
**Steam clips in one folder** (Bazzite): Steam stores each clip as a folder of video pieces, which Google Photos and phone syncs handle badly. `bash linux/auto-export-clips.sh` turns it on (no password): every 2 minutes, and 1 minute after login, `linux/export-clips.sh` turns each new clip into one `.mp4` named `<Game>_<date>_<time>.mp4` in `~/Videos/Clips` (no re-encoding, Steam's own clips are never changed or deleted). `--status`, `--now` (run once), `--remove`. Then sync that one folder to the phone and switch on Google Photos backup for it once. Untested on a real Bazzite; the first real check is `--now`.

**Power card** (Bazzite, Settings > Power; untested on a real Bazzite): power mode (power saving, balanced, turbo), a sleep timer (5 minutes to 5 hours or never; for the KDE desktop) and a battery charge limit (50, 60, 80 or 100 percent, kept after a restart). Mode and sleep work at once. The charge limit needs a one-time setup typed on the Bazzite keyboard: `bash linux/allow-power-control.sh` (`--print` shows what it writes, `--remove` undoes it). On Windows the same things are in the Remote PC tab, section Power; the charge limit there is set in MyASUS, which the button opens.
**Laptop controls** (Bazzite, in the Remote PC tab, which now opens on Bazzite; untested on a real Bazzite): the basic Remote PC buttons for Linux: sleep, restart and shut down (restart and shut down ask for a second tap), volume down / mute / up (5% steps, never above 100%), previous / play-pause / next, and apps (Open Steam, Big Picture on the laptop screen if you made the `bigpicture-laptop` shortcut, Close Steam). The phone sends only a word from a fixed list; the hub runs one fixed command for it. The power buttons need the same one-time setup as the charge limit: run `bash linux/allow-power-control.sh` again (it now also lets your user power off, restart and suspend, nothing else). Volume needs `wpctl` (PipeWire), the music keys need `playerctl`. The rest of Remote PC (Windows tools) stays Windows only.
**Remote PC on Bazzite looks like the Windows page** (step 1; untested on a real Bazzite): the Remote PC tab now draws the SAME page as on Windows, fed by a Linux engine (`src/pc/linux-actions.mjs`). It has the top bar with name and battery, the player bar (previous / play / next, volume slider, mute, now playing from `playerctl`), the sound output list (`wpctl`), Power (power saving / balanced / performance, the KDE sleep timer, the battery charge limit), the power buttons (lock, sleep, restart, turn off), Steam (user name, Open Steam, Big Picture) and a short app list. Not on Linux yet, and hidden or refused with a plain message: Bluetooth, the window list, clipboard, game list, your own buttons and app list, screen off, the screen timer, the NVIDIA switch. If the real page does not come up within 7 seconds, the simple Laptop controls card is shown instead.
**Update the Hub** (the update button at the top of the page, or a command): on Windows the button is "Restart everything" (pulls every project, restarts Remote TV, Vibe Edit and the hub); `Update-Hub.cmd` does the hub alone (pull, then restart the `VibeHub` task; untested). On Bazzite the same button updates the Hub ONLY (pull `--ff-only`, then the systemd user service restarts it; a failed pull means no restart), and `bash linux/update.sh` does the same from Konsole. The system itself (`rpm-ostree`) is never updated from here.

## Settings

`%USERPROFILE%\.vibehub\config.json` (created on first start):

```json
{ "port": 8800, "root": "C:\\Users\\you\\Documents\\GitHub", "hide": ["old-stuff"], "allow": ["loopback", "tailscale"], "servicePorts": {}, "console": true, "adminPort": 8809 }
```

`hide` leaves folders out of the list. Add `"lan"` to `allow` to also allow your home Wi-Fi (then also widen the firewall rule yourself). Restart by running Install.cmd again.

## If a project says "failed"

- **Public repos** work with no login. **Private repos** need Git itself signed in: open a normal terminal in the project once and run `git fetch`, sign in when asked. (GitHub Desktop's login is separate from command-line Git.)
- "no upstream" means the local branch is not linked to a GitHub branch yet.
- Log: `%USERPROFILE%\.vibehub\hub.log`.

## How it works

Same idea as RemotePc: a small Node server (`src/server.mjs`), a plain phone page (`src/web/`), a pairing key in the QR link (`src/auth.mjs`). A phone can only name a project; the folder always comes from the list the hub found itself. Tests: `node --test`.

## One icon per laptop

Keep only the Vibe Hub shortcut on your phone's home screen. Its **Home** tab has a button for Remote PC, Remote TV and Vibe Edit (paste each program's address once), and a **This laptop** card where you set the laptop's name and colour. The colour and the first letter of the name are drawn on the shortcut icon, so 3-4 laptops are easy to tell apart. After changing them, delete the old shortcut and add it again once to get the new icon.

## One app: Remote PC is inside

Remote PC (power menu, Steam and games, volume and sound output, Bluetooth, apps, clipboard, PIN) is now part of Vibe Hub: the **PC** tab. One pairing, one address, one icon per laptop. One bottom bar: **Code** (Projects, Services), **PC**, **Record** (instant replay, Bazzite), **Away**, **Settings** (the Console is a fold at the bottom). Each laptop has its own name and look (neon for ROG, tactical for TUF, ...), set in Settings. Try it without a laptop: `node bin/demo.mjs`.
