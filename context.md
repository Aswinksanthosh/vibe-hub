# vibe-hub: project memory

The phone page (over Tailscale) that pulls GitHub changes onto the laptops, controls them (Remote PC, Away mode, services, console), and shows the projects board. This repository also holds the **playbook** (`playbook/`): the rules and templates for starting or tidying any project with any AI.

Rules: `AGENTS.md`. Feature details: `docs/HUB-NOTES.md`. Playbook entry: `playbook/START.md`.

## Recent changes
- Playbook 1.3.0: `playbook/DESIGN-STANDARD.md` (phone-first floor checks, the AI look to avoid, how to check) and `playbook/BUILD-ROUTINE.md` (ask, spec, plan, build, test, review, ship); AGENTS.md rule 21; the self-check and the before-first-push checklist use them.
- Checklist is ONE plain list now (`## To do` in `todo.md`): no category cards, no add-category form, no category choice in the item editor (`single: true` for the todo kind in `src/web/lists.js`; the Repos list keeps its groups). New files start with one `To do` section.
- Intro & cross-chat persistent memory: shortened the one-line prompt in `playbook/INTRO.md` (and `src/intro.mjs` fallback) to `Read playbook/INTRO.md in {{HUB_URL}} and follow it.` and made `vault-01/overview.md` (`## Recent chats`) the single persistent memory file across all chats (no extra `memory.md`).
- Intro for a new AI chat: updated the prompt in `playbook/INTRO.md` (and `src/intro.mjs`) so every new AI automatically reads `vault-01` (`overview.md`, `projects.md`, `todo.md`, `repos.md`) and asks short questions before acting.
- Project Manager: replaced the Overview tab with a **Recommendation** tab (reads `## Recommendation` from `overview.md`, keeping the new-chat intro card underneath) and removed the Projects board tab so only Recommendation, Checklist, and Repos remain.
- Overview tab started again from scratch: three cards (What is next, Working fine, Done so far) read from `overview.md` in the vault; an AI refreshes it on "update the overview" (rule in `playbook/INTRO.md`). The bars and sentences are gone. List buttons no longer stretch (CSS fix).
- Project Manager tab rebuilt for the owner: Overview (sentences, status bars, next things), Checklist (`todo.md`), Repos (`repos.md`), Projects board. Lists live in vault-01, edited by hand (tick, edit, drag, move, delete with confirm) or by an AI; the Hub commits, never pushes. Details in docs/HUB-NOTES.md.
- Intro for a new AI chat: `playbook/INTRO.md` (what the AI reads first, says it read, token-efficient mode) and a card at the top of the Project Manager tab with the one line to paste plus the last 48 hours of commit titles (`src/intro.mjs`, route `/api/intro`; the vault is left out). Project AGENTS template and the bring-up checklist point to it.
- Now-playing bar: a title or artist that is too long for the bar now slides left (and back, with a pause at each end) instead of spilling out of the card; the slide carries on when the page redraws the bar.
- Top bar on every page: laptop name, battery + plug and a power-mode chip (tap to pick Efficiency / Balanced / Performance). The Vibe Edit tab became **Project Manager** (the projects board inside the Hub). Vibe Edit's code moved into the `vibe-editing` repository (history kept; the old starter files sit in its `archive/`).
- Projects board built live inside the Hub (Code > Services > Open Projects board): reads the vault's `projects.md` and each project's `context.md` every time it is opened.
- Projects board is easier to read: columns Working, Building, Idea, a small bar chart per project (changes per week for the last 8 weeks, read from each project's Git history on the laptop), and old projects (parked, or no change for 60 days) folded into a closed "Show old projects" list.
- Bazzite: `linux/screen-by-cable.sh` + `linux/pick-session.sh` (changed 2026-12-20): Gaming Mode ALWAYS starts; at boot the script only writes `/etc/environment.d/zz-vibehub-tv.conf` (DRI_PRIME=1, OUTPUT_CONNECTOR=HDMI-A-1,eDP-1,*) when an HDMI cable is in, and removes it when not. Old behaviour (no cable = KDE desktop) is gone; the script also deletes the old `zz-vibehub-session.conf`. Reason: the owner showed that a fresh Bazzite (no env file, no script) boots Gaming Mode on the laptop screen; the old workaround file broke it. Laptop-screen case tested on the real laptop; cable-in case with the new script NOT yet tested.
- Power card: Windows keeps it in the Remote PC tab (section now called Power: power mode, screen and sleep timers with 3 h and 5 h added, battery, and a Charge limit row that opens MyASUS). On Bazzite a new Settings > Power card (`src/power.mjs`, `/api/power/*`, `web/power.js`) sets power mode (powerprofilesctl), the KDE sleep timer (kwriteconfig6) and the charge limit 50/60/80/100 (units from `linux/allow-power-control.sh`, run once on the Bazzite keyboard). Untested on a real Bazzite; the KDE keys and the reload call are the least certain part.
- Laptop controls (Bazzite): `src/linuxpc.mjs`, routes `/api/lpc/state|power|volume|media|app`, `src/web/lpc.js`, section `#hlpc` inside the Remote PC tab (`tabs.js` calls `window.LPC.open()` there; on Windows the PC page starts as before; `/api/availability` turns `pc` on when the laptop controls work). The basic Remote PC buttons for Linux (power, volume, media keys, Steam / Big Picture). Fixed words only; `linux/allow-power-control.sh` polkit rule now also allows login1 power-off, reboot and suspend for the hub's user. Untested on a real Bazzite.
- Remote PC on Linux, step 1: `src/pc/linux-actions.mjs` (`createLinuxActions`, wired in `src/pc/module.mjs` for `platform === 'linux'`) returns the same data shapes as the Windows `createActions` (info, header, run, media ...), so `src/web/pc.js` draws the same page (small `pc.os === 'linux'` switches: labels, charge-limit dropdown, no Bluetooth / Windows list / app manager cards). `createPcApi` accepts only `actions.names` on Linux (`NAMES`). The simple Laptop controls card (`lpc.js`) is the fallback if the page has not come up after 7 s. Steps 2+: Bluetooth, games, clipboard, window list.
- Update the Hub: Windows keeps "Restart everything" (`src/updateall.mjs`, all projects) and gets `Update-Hub.cmd` (hub alone, untested). On Linux `createUpdateAll` takes `platform` and runs `goLinux()`: pull the hub's own folder `--ff-only`, then `services.restartSelf()` (exit 75; the systemd user service has `Restart=on-failure`); no project name from the phone is used, no Windows tasks. `linux/update.sh` does the same from a terminal. No `rpm-ostree` update.
- Boot menu default: two locked tasks, `VibeHub-BootMenu-Default` (Windows, `default_selection Microsoft`) and `VibeHub-BootMenu-DefaultLinux` (`default_selection "Bazzite,Fedora"`, `LINUX_SELECTION` in `src/bootmenu.mjs`). `/api/boot/default` takes `os: windows|linux` (anything else is refused). The Bazzite title match is a GUESS (the real rEFInd title was not seen): untested; Boot-Setup.cmd must be re-run once to register the new task.
- Boot-Setup in small steps: `bootSetupSteps()` in `src/bootmenu.mjs` (one PowerShell call for the answer folder, one per locked task); `bin/boot-setup.mjs` runs them one by one. Reason: all of it in ONE `-EncodedCommand` was ~53,000 characters and Windows refused it (`spawn ENAMETOOLONG`, limit about 32,700) once a fifth task was added. No temporary file is used on purpose (an elevated script in the user's temp folder could be swapped by a normal program). A test fails if any step gets too long.
- `memory.md` (public-safe, short) is the first file to read in a new chat; it points to the owner's private `vault-01/memory.md` for personal details. Keep personal facts out of it (the playbook check enforces this).
- Rules and templates moved in from the old `project-manager` repo: `AGENTS.md` (one rule file for every AI), `playbook/`, and the long Hub notes moved to `docs/HUB-NOTES.md`.
- Console Clear button, Boot menu (rEFInd) switch, copy buttons in the Console (plus an optional tick box that copies for Claude by itself when a command ends).
- Linux / Bazzite: `linux/install.sh` (start at boot as a systemd user service) and the Gaming Mode card (Laptop screen / TV switch) with `linux/allow-gaming-switch.sh` (one polkit rule + one desktop unit). Ran only against a pretend `systemctl`.

## Next
- Try the projects board on the real laptop (keep `vault-01` next to the Hub; set `boardOwner` in the Hub settings for GitHub links).
- Try the Gaming Mode card on the real Bazzite: run `bash linux/allow-gaming-switch.sh` once on its keyboard, then tap Laptop screen. Not verified there: Plasma starting from a service on the NVIDIA laptop, and whether SELinux allows it.
- On Bazzite the Diary, PR Plan and Projects board need `vault-01` cloned next to the Hub (or `vaultDir` / `diaryDir` / `prDir` set).
- Power-mode chip in the top bar (Efficiency / Balanced / Performance, last chosen mode, tap to change) using a light `/api/pc/mode` route.
- Owner, in GitHub: switch the default branch to `main`, then delete the old `claude/...` branches (the laptop follows the old one until then).
- Licence: move to PolyForm Shield after showing the owner the change.

## Open problems
- Everything Windows-specific is tested only against a pretend PC, not the real laptops.
- The old `project-manager` repository should be archived on GitHub once nobody uses its link.

## Fix the vibe-coded mistakes (checklist)
- No silent `catch {}` that hides a real error.
- No secrets, personal data, IP addresses or device IDs in the repo or its history.
- Every phone-supplied value is picked from a fixed list, never used as a path or command.

- Gaming Mode card: automatic switch to the laptop screen (off by default, see docs/HUB-NOTES.md). Untested on the real laptop.
