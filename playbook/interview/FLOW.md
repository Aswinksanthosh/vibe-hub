# Flow: from idea to first push

Follow the steps in order. Gates (🔒) mean: stop and wait for the owner's clear "yes".

## 0. Prepare (no questions yet)

- Read `AGENTS.md`. Try to read the owner's vault (`playbook/vault/PROTOCOL.md`). Note what you can and cannot read.
- Say in one line what is about to happen: "A few rounds of questions, then a one-page brief for your yes."

## 1. Interview (3 to 4 rounds)

Ask the rounds in `QUESTIONS.md` one at a time. Offer ready answers the owner can tap. Do not move on while an answer is unclear. If the owner says "not sure", pick the safe default listed there and say so.

## 2. Brief

Fill `BRIEF.template.md` (one page). Show it. 🔒 **Gate 1: the owner approves the brief.** Change it until they say yes.

## 3. Stack

Read ONLY the matching playbook in `playbook/types/`. Offer 2 options with pros and cons in plain words, and a recommendation. 🔒 **Gate 2: the owner picks the stack.**

## 4. Data, logins, money

If the project stores data, uses accounts, API keys, cookies or anything paid, list exactly what and where. 🔒 **Gate 3: the owner approves each one.** Never invent a paid or new account.

## 5. Name and repository

Suggest 3 short repository names. 🔒 **Gate 4: the owner picks one and creates the GitHub repository themself** (public by default, licence PolyForm Shield, branch `main` only). Wait for them to say it exists. Do not create it for them.

## 6. Skeleton

Copy the files from `playbook/templates/` into the new project and fill every `{{PLACEHOLDER}}`. Placeholders for personal facts come from the vault or from asking, never from guessing. Include `LICENSE`, `.gitignore`, `.gitattributes`, `README.md`, `context.md`, `AGENTS.md` (the short project version), `RESUME-WITHOUT-AI.md`, `HEALTH-CHECK.md`, `SECURITY.md` and the tests workflow.

## 7. Tiny first version

Build ONE small working piece the owner can try right away. Say how to try it in two lines.

## 8. Checks

Run the project's tests, then `playbook/checklists/before-first-push.md`. Fix what fails or tell the owner plainly what you could not check.

## 9. Vault

Write the private facts to the vault: `<project>/CONTEXT-PRIVATE.md` and a line in `projects.md`. If you cannot write there, give the owner the exact text to paste (see `playbook/vault/PROTOCOL.md`).

## 10. First push

Commit in small steps, run `git status` first, push to `main` only. End with the 🚨 safety section from `AGENTS.md` and a two-line "what next" list.
