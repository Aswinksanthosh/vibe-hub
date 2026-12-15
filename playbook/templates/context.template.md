# Context: {{PROJECT_NAME}}

Read this first in any new session. Update it **in the same commit** as every change or idea (owner's rule). Never put personal data in this repo (names, real IP or MAC addresses, serial numbers, keys, emails). Private facts live in the owner's private vault.

## Goal

{{ONE_PARAGRAPH}}

## Decisions (newest at the bottom)

- {{DATE}}: project started from the playbook (version {{PLAYBOOK_VERSION}}). Brief approved by the owner.

## How it works

{{SHORT_DESCRIPTION_AND_MAIN_FILES}}

## Rules for this project

- Follows `AGENTS.md` in this repo, which points at the owner's playbook rules.
- One branch only: `main`.

## Not tested on the real target

- {{LIST_OR_NONE}}

## Backup

Copies: GitHub (this repo) and {{WHERE_ELSE}}. Last restore test: {{DATE_OR_NEVER}}.

## Fix the vibe-coded mistakes (checklist, tick when done)

- [ ] No keys, tokens or personal data in the files or the history
- [ ] No silent errors (`catch {}`, ignored return codes): each one logs or tells the user
- [ ] Tests exist and run in CI
- [ ] Biggest files and functions are split by feature
- [ ] No dead code or unused dependencies
- [ ] Accessibility checked on a real phone
- [ ] Uninstall removes everything the install added (if there is an installer)

## Backlog

- {{IDEA}}
