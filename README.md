# vibe-hub

A page on your phone with **one Pull button per project**, so the laptop gets what you coded from your phone.

- Lists every Git project inside `Documents\GitHub` by itself (a new project shows up on its own).
- Each card: branch, last commit, "N new" when GitHub has something new, unsaved changes on the laptop, and a **Pull** button.
- **Pull all** at the top, **Refresh** asks GitHub what is new.
- Safe: it only runs `git pull --ff-only`. It can bring new commits in, but never overwrites or merges your own unsaved work; if there is a clash it shows the message and stops.
- Pulling `vibe-hub` itself restarts it automatically.
- Private: only your laptop and **Tailscale** can reach it, and only a paired phone (QR code) can use it. No accounts, no cloud, no npm packages.

## Vibe Edit tab: reels from your phone

Needs the **vibe-edit** project cloned next to the others (`Documents\GitHub\vibe-edit`) and its Install.cmd run once.

1. Open the **Vibe Edit** tab, paste an Instagram / YouTube / TikTok link, choose English or Malayalam, tap **Analyze**.
2. The laptop downloads and reads the video (the first run downloads the speech model, a few minutes). The tab shows progress; you can close the page and come back, it keeps going.
3. The short text report appears. **Copy report** puts it on the clipboard to paste into a Claude chat. Earlier reports are listed under it.

Safety: a phone can only send `http(s)` links to the video sites in the list (settings key `videoHosts`), never a file path or a home-network address; one video at a time.

## Services tab: restart the background programs

Shows a light for **Remote PC**, **Remote TV**, **Vibe Hub** and **Tailscale** (running / stopped / not installed) with a **Restart** (or **Start**) button each, and **Restart apps** for the first three (the hub itself last, then it comes back by itself; the page waits and reconnects).

- Each program is a Windows scheduled task that starts hidden at sign-in. A restart stops the task, ends any leftover program, and starts the task again, then checks that its port answers.
- **Tailscale** is a Windows service and needs administrator rights, so Install.cmd (which asks once) creates a locked task `VibeHubRestartTailscale` that does only that. Restarting it drops the phone's connection for about 20 seconds. If you never re-run Install.cmd, the button says so.
- A phone can only send an id from a fixed list; the commands are built from constants. If a program uses another port, set `servicePorts` in the settings, e.g. `{ "remotepc": 8791 }`.
- Everything starts at **sign-in**, not at power-on. If the laptop is on but nobody signed in, nothing runs.

## Install (Windows)

1. Clone this repo into `Documents\GitHub` (where your other projects are). Do not move the folder later.
2. Double-click **Install.cmd** and say yes to the administrator question. It installs Node.js and Git if missing (winget), opens the Tailscale-only firewall port 8800, starts the hub hidden at every sign-in, and shows a **QR code**.
3. On the phone (Tailscale app signed in to the same account), scan the QR code, then use the browser menu **Add to Home screen**.

More phones: **Pair-Phone.cmd**. Remove everything: **Uninstall.cmd**. Run Install.cmd again to repair or restart.

## Settings

`%USERPROFILE%\.vibehub\config.json` (created on first start):

```json
{ "port": 8800, "root": "C:\\Users\\you\\Documents\\GitHub", "hide": ["old-stuff"], "allow": ["loopback", "tailscale"], "vibeEdit": "", "videoHosts": [], "servicePorts": {} }
```

`hide` leaves folders out of the list. `vibeEdit` is the vibe-edit folder (empty = the `vibe-edit` folder next to the other projects). `videoHosts` replaces the allowed video sites (empty = Instagram, YouTube, TikTok, Facebook, X, Vimeo, Reddit). Add `"lan"` to `allow` to also allow your home Wi-Fi (then also widen the firewall rule yourself). Restart by running Install.cmd again.

## If a project says "failed"

- **Public repos** work with no login. **Private repos** need Git itself signed in: open a normal terminal in the project once and run `git fetch`, sign in when asked. (GitHub Desktop's login is separate from command-line Git.)
- "no upstream" means the local branch is not linked to a GitHub branch yet.
- Log: `%USERPROFILE%\.vibehub\hub.log`.

## How it works

Same idea as RemotePc: a small Node server (`src/server.mjs`), a plain phone page (`src/web/`), a pairing key in the QR link (`src/auth.mjs`). A phone can only name a project; the folder always comes from the list the hub found itself. Tests: `node --test`.
