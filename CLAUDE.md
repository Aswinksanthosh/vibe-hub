# vibe-hub: notes for Claude

The owner vibe-codes from a phone and wants short answers, few tokens, and questions before big builds. This project is the phone page that pulls GitHub changes onto the laptop (one button per project).

- Plain Node 20+, no npm packages, no build step. Page rules (tested): no inline script/style, text only via `textContent`.
- Phones may only name a project from the list the hub found; never use a phone-supplied string as a path. Pull is `--ff-only` only. Keep it that way.
- `*.cmd` files stay ASCII with CRLF. `src/auth.mjs`, `net.mjs`, `fsutil.mjs`, `qr.mjs`, `vendor/qrcode.mjs` come from the owner's RemotePc repo; credit in `THIRD-PARTY.md`. Never edit `src/vendor/qrcode.mjs`.
- Run `node --test` before pushing. The PowerShell installer cannot be run on Linux, so say plainly when a change to it is untested.
- The owner does not want RemotePc itself changed from here (another chat owns it).

## Console and admin mode (security rules: do not weaken)

- Console tab = `src/shell.mjs` (command runner) + routes `/api/shell/*` (normal rights, no PIN, owner's choice) and `/api/admin/*` (a fixed list of operations passed to the helper).
- The elevated helper (`admin/agent.mjs`, `bin/admin-agent.mjs`, task `VibeHubAdmin`) is a separate program: 127.0.0.1 only, JSON only, Host header checked, does nothing until the right PIN arms it, PIN checked INSIDE the helper with a lockout, random session token on every request, state in memory only, timer stops running commands. The PIN hash is in `%ProgramData%\VibeHubAdmin` (admin-only ACL, set by `install.ps1`). The PIN can only be set by `bin/set-pin.mjs` from an administrator window (stdin, never the command line). Never add a way to set or read the PIN from the phone or the hub.
- A phone only names a project from the hub's own list; the hub turns it into a folder. Pulls stay `--ff-only`.
- `install.ps1` (PIN prompt, icacls, elevated task) cannot be run on Linux: say plainly when a change to it is untested.

## Away mode

- `src/away.mjs`: fixed powercfg/registry/schtasks commands only (the phone sends just a duration and a screen time from fixed lists). It saves the previous values to `away.json` BEFORE changing anything and never overwrites them while active; the timer and the hub's startup `resume()` restore them. The NVIDIA card is left ON by default (owner's choice); it is switched off only when the owner ticks the box or uses the separate NVIDIA button, and only through RemotePc's existing admin tasks (never touch RemotePc's code). Never remove the "other adapter exists" check. Never change a setting that could not be read first (it could not be restored). The Windows commands are untested on a real laptop (only tested against a pretend one): say so when you change them.

## Restart everything

- `src/updateall.mjs`: fixed steps only (pull --ff-only in the hub's own project list, Remote PC's OWN updater `bin/update.mjs` found by its package name, restart Remote TV / Vibe Edit, the hub last). Progress is written to `update-all.json` BEFORE the hub restarts itself so the phone can read the result afterwards; a stale "running" state from a cut-off run is closed on startup. Never change RemotePc's code from here; never restart Tailscale or the admin helper from this button. The same run can be limited to ONE project (`start({ only, pull })`: `only` must be a name from the hub's own project list; `serviceOf` in bin/hub.mjs maps folder names to programs); a project that is not a program is only pulled.

## One icon per laptop (Home tab) and colour themes

- Home tab (`src/web/home.js`, routes `/api/links/*`, `/api/laptop/*`): one shortcut per laptop. Buttons open Remote PC / Remote TV / Vibe Edit. Each program has its own pairing key, so the owner pastes its address ONCE; only the KEY is stored (`~/.vibehub/links.json`, never in GitHub) and only if the pasted address uses that program's own port (`links.keyFromPaste`). The link is rebuilt from the address the phone uses now + the program's fixed port (`services.info`), so a phone can never make the hub point anywhere else. The hub itself cannot be linked.
- Name and colour of the laptop (`config.name`, `config.theme`; `src/themes.mjs`): `/theme.css`, the manifest name and the icons (`src/icon.mjs`, drawn from scratch: rounded square in the accent colour + the first letter) all follow them. `auto` picks a colour from the laptop name. Never edit RemotePc/RemoteTv for this.
- Start-at-login switches (`services.setStartup`, `/api/services/startup`): Remote PC / Remote TV / Vibe Edit only, by enabling or disabling their scheduled task (fixed task names from `SERVICES`, never phone text). The hub is ALWAYS on and has no switch (`kind: 'self'` is refused). A running program keeps running; only the next sign-in changes. Untested on a real laptop (only a pretend Windows): say so.
- Paired phones card on the Home tab (`/api/devices/*`): lists, forgets one, or forgets all phones of the hub and of Vibe Edit (Vibe Edit's own `~/.vibeedit/phones.json`, read and changed through the same auth module; its program notices the file change by itself). Never sends key fingerprints to the phone. Remote PC / Remote TV phones are NOT touched from here (they have their own Forget buttons; the owner wants those programs left alone).
- Vibe Edit's Open button can be set up automatically (`/api/links/auto`): the hub pairs itself in Vibe Edit's own phones file (label "Vibe Hub link") and saves that key; forgetting it (or forgetting all in Vibe Edit) also removes the saved link. Only Vibe Edit, never Remote PC / Remote TV.
- Layout: the tab bar is fixed at the bottom (thumb reach); Home = tiles for Vibe Edit / Remote PC / Remote TV (tap = open, or set up), quick buttons (pull all, restart everything, Away, Console), and folded sections (links + start-up, paired phones, this laptop). Restart everything lives in the Services tab; its progress is a one-line strip, details collapsed by default.
- Projects folder fallback (`chooseRoot` in `src/projects.mjs`, used by `bin/hub.mjs`): when `root` in the settings holds no Git projects, the folder the hub itself lives in is used, otherwise Restart everything finds no projects to pull and the laptop never gets new code (seen on the owner's laptop: the update steps listed no pulls).
- Pull (`projects.pull`): a branch not linked to GitHub is fetched and linked to the same-named remote branch (never a different one); a branch that is not on GitHub, unsaved changes in the way, diverged history, no internet, login and ownership problems are explained in plain words (`explain`) before Git's own last lines. Still `--ff-only`, nothing is ever overwritten. Restart everything always pulls the hub's own folder too (`selfPull`), even when it is not inside the projects folder.

## Remote PC built in (`src/pc`, tests `test/pc`)

- `src/pc/` is a COPY of the owner's RemotePc code (MIT, credit in THIRD-PARTY.md) started inside the hub by `bin/hub.mjs` (`startApp`, port 8791, config `remotePc: false` turns it off). It keeps using Remote PC's own folder `~/.remortstartpc` (settings, paired phones, PIN, buttons), so nothing has to be set up again. If the old separate Remote PC still owns port 8791 the copy stays out of the way (EADDRINUSE is logged, not an error). The owner is retiring the old program: this copy replaces it. Changes made to the copy: no self-update, version/links from the hub's package.json, settings tools open from the old install folder if it exists. Never edit the RemotePc REPO from here; re-copying newer RemotePc code over `src/pc` is fine but redo those changes.
- The hub can pair itself into Remote PC (`/api/links/auto` for `remotepc`) and lists/forgets its phones like Vibe Edit's.
- NOT brought over yet (phase 2): its installer, admin-setup tasks (GPU, clear sound), Wake-on-LAN setup, Fix-It/doctor `.cmd` helpers. The hub's `install.ps1` opens port 8791 for Tailscale (untested on Windows: say so). Do not uninstall the old Remote PC before its admin tasks have been ported if the owner still uses GPU or clear-sound switches.
