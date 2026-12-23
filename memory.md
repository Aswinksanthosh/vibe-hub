# memory.md

Read this first in a new chat. Last updated 2026-12-22. It is short on purpose (keep it to one screen; long history stays in the other files and is read only when needed): this repository is **public**, so no personal details are kept here.

## What this project is
Vibe Hub: a plain Node.js page the owner opens on a phone to control their own laptops over Tailscale (projects board, Record tab, Away tab, power, Remote PC, updates, boot menu). No npm packages.

## How the owner wants to be helped
- The owner is a beginner and wants to spend as few AI tokens as possible: ask short questions before building anything big, then answer directly. Be friendly and brief.
- Put what must be read after a 👉. Say what a feature is first, then when it is needed.
- After any change to a page, route, upload, login, stored data or published content, end the reply with a 🚨 section in plain words: real problems and fixes, or "Checked: nothing risky found (this is not a guarantee)", plus what could not be checked.
- Each command to run goes in its own code block.
- **Where to edit:** after a long gap in a chat, ASK whether to edit the laptop's vibe-hub folder or the cloud copy (then push); do not assume. When editing on the laptop, the Hub still needs a restart to load new code. Phone sessions on the cloud always push to `main`, and the laptop gets it with Update & restart.
- **No separate preview Hub (dropped 2026-12-22):** the owner already sees a preview in the app tab, so do not set up `node --watch bin/demo.mjs`. Show screenshots, then push when the owner says yes.
- **Remote PC button (4th in the bottom bar):** hidden until links.md in the private vault has a link titled "Remote PC"; the address and key live only there, never in this repo. Remote PC itself is the separate RemotePc app.
- Screen by cable (Bazzite): fixed 2026-12-22 to use the real connected HDMI port name (HDMI-A-3 on the owner's laptop, not a fixed HDMI-A-1). The boot service must be installed with `bash linux/screen-by-cable.sh` (password in the Bazzite terminal); not yet confirmed at a real boot with the TV.
- **TV / Gaming Mode dropped (2026-12-23):** the owner no longer uses the TV, and a boot into a black screen happened with the automatic switch and the HDMI script. Goal now: Bazzite boots to the normal laptop desktop. Do not add more TV, HDMI or Gaming Mode switching; turn the automatic switch off and remove `linux/screen-by-cable.sh` (`--remove`) on the laptop. The code stays in the repo, unused.
- Voice typing: "best site", "bear site" and similar mean **Bazzite** (a Linux system).
- **Only the `main` branch. Do not create extra branches.** Push straight to `main` (the owner allowed it); run the tests first and say if they could not run. If a tool forces a temporary branch, merge it at once and tell the owner which branch to delete.
- **At the end of every task, update this file** (state, open items, the date). The owner should never have to ask. Mark facts older than a month "check first".
- Save tokens: ask one or two questions before a big build and build only the smallest first step; give one short command per line and say which system it is for (Windows or Bazzite) and which folder to run it in; mark anything unverified; do not read very large history files whole, search them.
- Only the `main` branch is used. Never put secrets, keys, pairing codes, addresses, videos or personal data in this repository.

## State (2026-12-20)
- Bazzite: Steam clips are exported to one `.mp4` folder by `linux/auto-export-clips.sh` (works); each Steam original is deleted after export, and a deleted `.mp4` is not made again. Console has one clipboard button (`Get PC clipboard and copy`), same as the Remote PC page. Boot script v2 (`linux/pick-session.sh`) is not yet tested with the cable in.

- The owner allowed changing all repos including RemotePc (2026-12-20). RemotePc now has the optional command box (off by default, switched on in that PC's own Settings); untested on a real Windows PC.

- UI (2026-12-20): ONE bottom bar Code | PC | Record | Away | Settings (the top menu is gone); Remote PC has no bottom Power card (the top power icon does it) and RemotePc folds Theme and Phones together. The Console is now a fold at the bottom of Settings. Still to do: rare Remote PC cards folded.
- Board REMOVED (2026-12-22, owner rarely used it): its code is deleted; `vault-01/todo.md` and `repos.md` stay as plain files. The new **Record** tab holds instant replay (light, 30 s / 60 s / 5 min / 10 min buttons); recording must NOT be added to the Remote PC tab (owner's rule).
- Gaming Mode: the recorder crashed (no `wayland-0`); fixed by `linux/replay-run.sh` (picks `gamescope-0`), NOT yet confirmed on the laptop. A desktop icon 'Vibe Hub' (`linux/desktop-shortcut.sh`, in `linux/INSTALL.md`) opens the Hub on the laptop without Tailscale.
- Navigation rebuilt (2026-12-22, awaiting the owner's yes before push): bottom bar Code | Gaming | Reference, each with its own top row of small tabs (Code: Console, Projects, Services, Setup; Gaming: Record, Power, Away, Nvidia, Start-up; Reference: Links (also holds the Diary App and PR Plan links; the Projects board stays a card at the bottom of Code > Services), Tasks (max 5, each with a delete button: tap once to ask, tap again to delete; it removes that line from todo.md and makes a local commit in the vault, never pushed), Repos (colour tags + tap-to-filter chips, one colour per category in file order), read from the vault's links.md, todo.md, repos.md). No Remote PC tab: its screens are deleted (2026-12-22; the standalone remote is the RemotePc repo). The engine `src/pc/`, `pc-common.js` and `pc.css` stay because the top battery chip, Record and the Console clipboard use them. Old plan text follows. Navigation rebuild (planned, 2026-12-22): the owner finds the Hub hard to navigate. Proposed tabs: Now (daily buttons) | Code | Record | Game (power mode, Nvidia, battery limit, Gaming Mode, Steam) | Setup (rows: This laptop, Phones, Start-up, Console, Remote PC). Away tab and the Code sub-tab row go away. A tap-through mock-up exists as a private page; the owner has not approved the real rebuild yet. Do not change the RemotePc repo.
- Repos to try later: the researched list is the Hub page **Reference > Try** (data `src/trylist-data.json`, 34 repos read by hand on 2026-12-22, none run or installed; website design repos come first; risk tags and token numbers are estimates). The owner's To try / Tried / Skip marks are saved on the laptop only (`~/.vibehub/try-marks.json`), never in GitHub. `docs/REPOS-TO-TRY.md` is the quick list; the page wins if they differ. To add a repo, add an entry to the JSON (the tests check links, flags and dates). Needs 'Update & restart' on the laptop to show. Not yet seen on the real phone.
- Tutorials: standalone guides, installers and a one-page web guide (a tab per project) live in the public Tutorials repo (link at the top of README.md). The Hub's replay and Steam-clip scripts are COPIED there; keep them in step. Last updated 2026-12-22.
- Controller shortcut does NOT work in Gaming Mode (checked 2026-12-22: no key or gamepad reached the listener). Owner chose phone-only saving. Open idea: trigger the save when Steam makes its own clip folder.
- Record tab has a 'Turn on / off the recorder' button and '5 min / 10 min' memory buttons (how long the replay keeps, to save RAM; 10 min only for boss fights; switching restarts the recorder). Re-run `bash linux/replay-service.sh` once after pulling so the service reads the setting.
- Instant replay on Bazzite (2026-12-22): works for saving; the controller shortcut (L4 F7 30 s, L5 F5 60 s, R4 F8 5 min, R5 F6 10 min) can now read Steam's virtual keyboard after `linux/replay-pad-access.sh`; everything starts at boot (`replay-service.sh --boot`, linger on). Not yet confirmed: a button press actually saving in Gaming Mode, and the sounds.
- Folders (2026-12-21): Vibe Edit now lives in the `vibe-editing` repo and folder (old `vibe-edit` repo is gone); the Hub maps both folder names to the Vibe Edit program. Every repo is `main` only.

- Instant replay (2026-12-22): new `linux/replay-service.sh` + 'Save instant replay' button, built for Gaming Mode, NOT yet tried on the laptop (check first: the owner must run it and report `--doctor`).

## Where to read next
- `AGENTS.md` (the rules for every AI tool), then `context.md` (decisions and state), then `docs/HUB-NOTES.md` (feature notes) and `README.md`.
- Tests: `node --test`. Docs check: `node playbook/check.mjs`.
- The owner's **private** notes (devices, history, state, to-do list) live in a separate private repository named `vault-01`. If it is attached to this chat, also read its `memory.md`. If it is not attached, ask the owner to attach it. Never copy anything from it into this repository.
