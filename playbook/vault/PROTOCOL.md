# Vault protocol: private facts

The vault is the owner's **private** repository (default name `vault-01`). It holds everything that must not be in a public repo.

## What goes in the vault
- Real names, addresses, device names, IDs, accounts, boot or setup notes.
- The full history and playbook of each project: `<project>/CONTEXT-PRIVATE.md`.
- `projects.md`: one line per project (name, repo URL, status, visibility, licence, backup place). The projects board in the owner's Vibe Hub reads it, so keep the Status column honest and the `## Open items` list short.
- The NAMES of secrets and where the real values live. Never the values themselves.

## What never goes anywhere
Passwords, tokens, API keys, recovery codes. Tell the owner to keep those in a password manager or on paper.

## Reading the vault
1. If you can read the vault repository, read only `projects.md` and the one project folder you need.
2. If you can NOT read it (no access in this tool): do not stop. Ask the owner for exactly the private facts you need (one short question at a time), then give them the text to paste into the vault, using `CONTEXT-PRIVATE.template.md` and `projects.template.md`.
3. Never copy private facts into the public repo "to be helpful".

## Writing the vault
Only with the owner's permission and only if you have write access. Otherwise give the text to paste. Keep entries short, dated, and in plain words.
