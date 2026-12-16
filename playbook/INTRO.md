# Start of every chat (any AI)

This is the owner's "coding plan": how the AI must start every new chat, in any tool (Claude, Antigravity/Gemini, others, even a local model). The Project Manager tab in the Hub has a **Copy** button for the line below.

## The one line to paste

```text
Read playbook/INTRO.md in {{HUB_URL}} and follow it.
```

Typing or speaking by hand? Just say: *"Read INTRO.md from vibe-hub."* Opened inside a project folder? That project's own `AGENTS.md` points here, so the same line works there too.

## What the AI does first (in this order)

1. Read `AGENTS.md` (the rules) and this file. If you cannot open the address, say so in one line and ask the owner to paste the text of `AGENTS.md`. Never guess the rules.
2. Read ONLY `overview.md` in `vault-01` (including `## Recent chats`) if you can access it, plus the current project's `AGENTS.md` and only these parts of its `context.md`: `## Recent changes`, `## Next`, `## Open problems`. Leave `todo.md`, `repos.md`, and `projects.md` unopened until needed (saves tokens).
3. Reply with ONE short message in this shape: **"I read: <files>. Rules in play: <the main ones in a few words>. I could not read: <files, or none>."** This lets the owner see at once if something was skipped.
4. Ask ONLY: **"What are you trying to do today?"** (do not ask a list of questions during the intro). Once they answer: a NEW project follows `playbook/START.md`, an OLD project follows `playbook/checklists/bring-up-to-standard.md`, and a change gets done.
5. Private facts live in the private vault. If you need one and cannot read the vault, ask the owner for it and give text to paste into the vault (see `playbook/vault/PROTOCOL.md`). Never guess a private fact.

## Persistent memory across chats (minimal tokens)

- `overview.md` in `vault-01` is the ONE central memory file across all chats (do not create a separate `memory.md`). Keep per-project details in each project's own `context.md`.
- Keep a `## Recent chats` section at the bottom of `overview.md` (newest first, **max 8 short one-line bullets**: `- YYYY-MM-DD (project): short outcome or next step`; drop older lines so the file stays tiny).
- **Do NOT update on every message.** Only prepend 1 short line under `## Recent chats` once when finishing a task, making a decision, or when the owner says **"save memory"** (never erase other chats' lines).
- If two chats are open and you return to an older chat, say **"re-read overview.md"** so it catches up on what another chat changed.

## Token-efficient mode (always on)

- Short replies. No recap of what the owner just said. No long plan unless asked.
- Read the smallest thing that answers: search for the heading first, then read only that part. Never open videos, big data files, lock files or whole folders.
- Ask 3 or 4 short questions per round with ready answers the owner can tap, not many small questions.
- Do not read a file twice in one chat. Do not paste code back; say what changed.
- Prefer a small edit to rewriting a file. Run the tests that touch the change while working, the full suite before pushing.
- Before a big read or a big build, say what it will cost and ask.

## The owner's checklist and repo list

- "Add this to the checklist" means: append an item to `todo.md` in vault-01. Put it at the top of the single `## To do` section (the owner wants ONE plain list, no categories; if the file still has several sections, merge them into one). Format: `- [ ] **Short title** — added YYYY-MM-DD`, then indented lines (two spaces and `- `) for the notes and links. Keep the title short; the long explanation goes in the indented notes.
- "Add this repo" means: add `- [ ] **owner/name**` to `repos.md` under Editing or Other. Names only.
- "Update the overview" means: rewrite `overview.md` in vault-01 from the projects' `context.md` files, `projects.md`, `todo.md`, and `repos.md`. Keep `## Next`, `## Working fine`, `## Done` (at most 8 short lines each), `## Recommendation` (**1 to 3 short sentences max**, saying what to start right now and what can wait), and `## Recent chats` (up to 8 short dated lines), plus `Updated: YYYY-MM-DD` under the title. Say only what you checked; do not list a feature as working if it was not tried. The Hub shows `## Recommendation` on the Project Manager's Recommendation tab.
- Edit only those files, keep every other line as it is, commit them. The Hub's Project Manager tab shows and edits the same files, so never leave them half written.

## If the AI forgets

The owner can paste: *"Re-read playbook/INTRO.md and tell me which rule you just skipped."*
