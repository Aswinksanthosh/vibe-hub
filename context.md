# vibe-hub: project memory

The phone page (over Tailscale) that pulls GitHub changes onto the laptops, controls them (Remote PC, Away mode, services, console), and shows the projects board. This repository also holds the **playbook** (`playbook/`): the rules and templates for starting or tidying any project with any AI.

Rules: `AGENTS.md`. Feature details: `docs/HUB-NOTES.md`. Playbook entry: `playbook/START.md`.

## Recent changes
- Top bar on every page: laptop name, battery + plug and a power-mode chip (tap to pick Efficiency / Balanced / Performance). The Vibe Edit tab became **Project Manager** (the projects board inside the Hub). Vibe Edit's code moved into the `vibe-editing` repository (history kept; the old starter files sit in its `archive/`).
- Projects board built live inside the Hub (Code > Services > Open Projects board): reads the vault's `projects.md` and each project's `context.md` every time it is opened.
- Rules and templates moved in from the old `project-manager` repo: `AGENTS.md` (one rule file for every AI), `playbook/`, and the long Hub notes moved to `docs/HUB-NOTES.md`.
- Console Clear button, Gaming Mode card (Laptop screen / TV switch), Boot menu (rEFInd) switch, copy buttons in the Console.

## Next
- Try the projects board on the real laptop (keep `vault-01` next to the Hub; set `boardOwner` in the Hub settings for GitHub links).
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
