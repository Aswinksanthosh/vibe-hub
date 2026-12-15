# Start here: a new project, or tidying an old one, with any AI

The playbook keeps your rules in one place, so you never copy rules between chats or AI tools. It works with Claude, Gemini or Antigravity, other tools, and even a local model: everything is plain Markdown.

## How to use it

1. Open a new chat in any AI tool.
2. Send the URL of this repository and one line, for example:
   - New project: *"Start a new project using this repo: <URL>. Read `playbook/START.md`."*
   - Old project: *"Bring this project up to standard. Rules are in this repo: <URL>. Read `playbook/START.md`."*
3. For a **new project** the AI reads `AGENTS.md`, then `playbook/interview/FLOW.md`. It asks questions in short rounds, writes a one-page **project brief**, and waits for your "yes".
4. It gives you a repository **name**. You create the repository on GitHub, then tell the AI.
5. The AI builds the folder from the templates, makes a tiny first version, runs the checks, and pushes to `main`.
6. For an **old project** the AI follows `playbook/checklists/bring-up-to-standard.md`.

## What is in the playbook

| Folder | What it is |
|---|---|
| `playbook/interview/` | The flow, the question rounds and the brief template |
| `playbook/types/` | One short guide per project type (static site, Node tool, Python tool, notes/guide) |
| `playbook/templates/` | Files copied into every new project (README, context.md, HEALTH-CHECK, licence, ...) |
| `playbook/checklists/` | Before the first push, definition of done, bring an old project up to standard |
| `playbook/vault/` | How the AI asks for private facts, and what goes in your private vault repository |
| `playbook/check.mjs` | A self-check for the playbook (`node playbook/check.mjs`) |

## Privacy

This repository is public and holds **no personal data**. Private facts live in your private vault repository (`vault-01`); the AI only asks you for them or reads them there. The projects board (Code > Services in the Hub) reads the vault's `projects.md` and each project's `context.md` on your laptop and is shown only over your private network.

## Without an AI

Every file is plain text. Read `AGENTS.md` for the rules and `playbook/interview/FLOW.md` for the steps, and follow them by hand.
