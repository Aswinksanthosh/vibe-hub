# Bring an existing project up to standard

Use this when the owner sends an existing repository's URL and says: "Bring this up to standard."

## 0. Rules
- Show the owner the plan first. 🔒 Wait for their yes before changing anything.
- One small commit per item. Run the tests before each push. Push to `main` only.
- Never delete a feature, file or library without asking. Never rewrite history or force-push.

## 1. Read (no changes)
Read `README.md`, `context.md` and the file list only. Note the type (static / Node / Python / notes) and open the matching playbook.

## 2. Compare with the standard
Make a table: each file or rule from the playbook, and whether the project has it.
- Files: `AGENTS.md` (short, project version, with the line that points to `playbook/INTRO.md`), `context.md`, `README.md`, `RESUME-WITHOUT-AI.md`, `HEALTH-CHECK.md`, `SECURITY.md`, `LICENSE`, `.gitignore`, `.gitattributes`, tests workflow.
- Rules: one branch (`main`), no personal data in files or history, tests exist, errors are visible, README matches the code.

## 3. Licence
The standard is PolyForm Shield 1.0.0. If the project has a different licence (for example MIT), **show the owner the difference and ask**. Copies people already received under MIT stay MIT: a new licence only applies to later versions. A fork keeps its original licence.

## 4. Fix, in this order
1. Secrets and personal data (including history: report it, do not rewrite history without approval).
2. Missing files from the table.
3. Tests and CI.
4. Visible errors and plain messages.
5. Code health (big files, dead code, dependencies).

## 5. Report
Give a top 10 ordered by risk (1 to 4 fix now, 5 to 8 soon, 9 to 10 nice to have), each marked checked / read / guess. Add the 🚨 safety section.

## 6. Vault
Add or update the project's line in the vault's `projects.md` and its `CONTEXT-PRIVATE.md` (or give the owner the text to paste).
