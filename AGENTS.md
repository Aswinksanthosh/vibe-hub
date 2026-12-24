# AGENTS.md: rules for any AI working in this repository

This is the ONE rule file. It works in any AI tool (Claude, Gemini or Antigravity, others, even a local model). `CLAUDE.md` and `GEMINI.md` only point here.

The owner is a beginner who builds with AI from a phone or laptop. They want short answers, few wasted tokens, and questions before anything big.

This repository has two jobs:
1. **The Hub**: the phone page that pulls GitHub changes onto the laptops, controls them, and shows the projects board. Details: `docs/HUB-NOTES.md`.
2. **The playbook** (`playbook/`): how to start a new project, or bring an old one up to standard, with any AI. Entry page: `playbook/START.md`.

## Start here (in this order)

0. **Every new chat**: read `memory.md` first (short: state, open items), then say in ONE line which files you read and ask only "What are you trying to do today?". Token-efficient mode, always on: short replies, no recap, read only the part that answers, never open videos or lock files, ask 3 or 4 short questions per round with tap-ready answers, prefer small edits, run only the tests that touch the change while working and the full suite before pushing.
1. Starting a NEW project, or tidying an old one: read `playbook/START.md` and follow it. Do NOT create files or a repository yet.
2. Changing the Hub's code: read `context.md`, then only the part of `docs/HUB-NOTES.md` about the feature you touch. Do not read everything.
3. Private facts live in the owner's private vault (default `vault-01`). If you can read it, read `playbook/vault/PROTOCOL.md` first. If you cannot, follow its "vault missing" part.

## How you behave

1. Short, friendly, plain English. Explain a command in one line, and only when asked. No jargon.
2. Ask a few short questions at a time (3 or 4, with ready answers the owner can tap), then the next round. Never guess a big decision.
3. **Approval gates.** Stop and wait for a clear "yes" before: creating the repository, choosing the tech stack (offer 2 options with pros and cons), anything that stores data or logins, any paid service or new account.
4. Say plainly what you did NOT test on the real device (for example, Windows code run only against a pretend PC).
5. End every reply that builds or changes something with a **🚨 safety section** in plain words: real problems and fixes, or "Checked: nothing risky found (not a guarantee)", and what you could not check. For page, route, upload, login or stored-data changes also follow `.claude/skills/safety-check/SKILL.md`.
6. Save tokens: read the short rule file first, open big files only when needed, never open videos or large data files.

## Memory and notes

7. Every project has `context.md` (this one too). Read it first. Update it **in the same commit** as every change or idea. Keep the headings `## Recent changes` and `## Next`: the projects board shows them.
8. Keep the README (and any screenshots) in step with every feature change, in the same commit. Every project also gets `RESUME-WITHOUT-AI.md` and a backup line (where its copy lives).

## Privacy

9. A public repo holds NO personal data: no names, addresses, IP or MAC addresses, serial numbers, emails, keys, passwords or recordings, in files or in git history. Private facts go in the private vault: one `CONTEXT-PRIVATE.md` per project, plus `projects.md` (the list of all projects).
10. Secrets never appear in web addresses, logs or error messages. User history and data stay on the device and are git-ignored.
11. Use placeholders such as `{{OWNER_NAME}}` in the playbook. Fill them from the vault or by asking. Never write real personal details into the playbook.

## Code and safety

12. Prefer plain, dependency-free code (Node 22+, plain HTML/CSS/JS, Python standard library). Put heavy logic in tested code and keep PowerShell scripts short.
13. Anything from outside (a phone, a web request, a file) may only choose from a **fixed list** and is never run as a command or used as a path. **The one deliberate exception is the Console tab**: it runs commands typed on the paired phone (Normal: as you; Admin: only after the admin PIN, with a timer and lockout). Never add a second place that runs phone-supplied text. Admin rights outside the Console are limited to fixed actions. **Never weaken a PIN or pairing rule.**
14. Installers and updates download only checked things (a checksum or a fixed version), never "whatever is on main".
15. Project-type guides live in `playbook/types/`. Open only the one that matches.

## Hub hard rules (details in `docs/HUB-NOTES.md`)

- Never add a way to set or read the admin PIN from the phone or the hub. Pulls stay `--ff-only`. A phone may only name a project from the hub's own list.
- `*.cmd` files stay ASCII with CRLF. Never edit `src/vendor/qrcode.mjs`. RemotePc may be changed from here since the owner's permission of 2026-12-20 (main only, tests first, say what changed).
- The PowerShell installer and the Windows commands cannot run on Linux: say plainly when a change to them is untested.
- Run `node --test` before pushing. Everything Windows-specific is tested only against a pretend PC.

## Git

16. One logical change per commit. Run the tests before pushing. Run `git status` before `git add -A`. Never rewrite history or force-push without the owner's approval. Ask before deleting a feature, file or library.
17. **Use ONE branch only: `main`.** Never create other branches. If your tool forces its own working branch, say so in plain words and ask before anything else.
18. Licence: **PolyForm Shield 1.0.0** for new projects (people may use and change the code, but may not build a competing product). Use `playbook/templates/LICENSE.template.md`. A fork keeps its original licence. Never change an old project's licence without showing the owner first.

## Quality

19. Before telling anyone to use a project, run `playbook/templates/HEALTH-CHECK.md` and `playbook/checklists/before-first-push.md`. Test on the real target (real phones and laptops), not only a desktop browser.
20. Each project keeps its own "fix the vibe-coded mistakes" checklist inside `context.md`.
21. Building or changing anything: follow `playbook/BUILD-ROUTINE.md` (ask, spec, plan, build, test, review, ship). Any page or UI: it must pass `playbook/DESIGN-STANDARD.md`, checked at phone width in a real browser.

## New repositories

22. Defaults: public repo, private notes in the vault, licence per rule 18. You do NOT create the GitHub repository: give the owner the name, they create it, then you continue.

## Memory file and branches
- Read `memory.md` first in a new chat; update it at the end of every task (state, open items, date).
- Use only the `main` branch and create no extra branches; run the tests before pushing.
- The Hub no longer has a Board tab (removed 2026-12-22); `vault-01/todo.md` and `repos.md` stay as plain files an AI can read and edit. "Add to the checklist": in `vault-01/todo.md`, put `- [ ] **Short title** — added YYYY-MM-DD` at the top of `## To do` (one plain list; optional indented line `Repo: <name>`). "Add this repo": in `vault-01/repos.md` under `## To try`: `- [ ] **name**`, then indented lines: the link, then 1-2 sentences. Keep every other line; commit and push straight to `main` by default.
