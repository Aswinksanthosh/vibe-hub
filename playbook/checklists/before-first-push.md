# Before the first push (and before making anything public)

Tick each box honestly. Mark an item **checked** (you ran it), **read** (you looked at the code) or **guess**. Say what you could NOT check.

## Secrets and personal data (most important for a public repo)
- [ ] Search every file for: emails, phone numbers, street addresses, IP and MAC addresses, serial numbers, usernames in paths (`C:\Users\...`, `/home/...`), keys and tokens (`ghp_`, `sk-`, `AIza`, `-----BEGIN`), real names of other people.
- [ ] Search the git history too (`git log -p` for the same patterns), not only the current files.
- [ ] `.gitignore` covers `.env`, `out/`, `raw/`, logs and key files.
- [ ] Screenshots and demo data are fake or cleaned.
- [ ] Private facts are in the vault, not here.

## Works
- [ ] Tests pass. Note the count.
- [ ] The README steps work word for word for a new person.
- [ ] Anything that needs real hardware or a real service was tried on the real thing, or is listed as not tested.
- [ ] Any page or UI passes `playbook/DESIGN-STANDARD.md` at 390 px wide (screenshots looked at, no sideways scroll, buttons not stretched, contrast and tap size measured).

## Failures are visible
- [ ] No silent `catch {}` or ignored errors without a log or a message.
- [ ] When something cannot work, the user sees one plain sentence saying why and what to do.

## Repo hygiene
- [ ] Only the `main` branch exists.
- [ ] `LICENSE` is PolyForm Shield 1.0.0 with the Required Notice line filled in.
- [ ] `README.md`, `context.md`, `AGENTS.md`, `RESUME-WITHOUT-AI.md`, `HEALTH-CHECK.md`, `SECURITY.md` exist and match the code.
- [ ] `git status` is clean and shows only the files you mean to publish.

## Result
Write the 🚨 safety section: real problems and fixes, or "Checked: nothing risky found (not a guarantee)", plus what you could not check.
