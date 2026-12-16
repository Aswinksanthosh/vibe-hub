# Start of every chat (any AI)

This is the owner's "coding plan": how the AI must start every new chat, in any tool (Claude, Antigravity/Gemini, others, even a local model). The Project Manager tab in the Hub has a **Copy** button for the line below.

## The one line to paste

```text
Before anything else, read {{HUB_URL}}: start at AGENTS.md, then playbook/INTRO.md, and do exactly what it says. Then tell me which files you read.
```

Opened inside a project folder? That project's own `AGENTS.md` points here, so the same line works there too.

## What the AI does first (in this order)

1. Read `AGENTS.md` (the rules) and this file. If you cannot open the address, say so in one line and ask the owner to paste the text of `AGENTS.md`. Never guess the rules.
2. Read the current project's `AGENTS.md` and only these parts of its `context.md`: `## Recent changes`, `## Next`, `## Open problems`. Read nothing else until it is needed.
3. Reply with ONE short message in this shape: **"I read: <files>. Rules in play: <the main ones in a few words>. I could not read: <files, or none>."** This lets the owner see at once if something was skipped.
4. Ask what we are doing today. A NEW project: follow `playbook/START.md` (ask questions in short rounds, write the one-page brief, wait for "yes"). An OLD project: `playbook/checklists/bring-up-to-standard.md`. A change: do it.
5. Private facts live in the private vault. If you need one and cannot read the vault, ask the owner for it and give text to paste into the vault (see `playbook/vault/PROTOCOL.md`). Never guess a private fact.

## Token-efficient mode (always on)

- Short replies. No recap of what the owner just said. No long plan unless asked.
- Read the smallest thing that answers: search for the heading first, then read only that part. Never open videos, big data files, lock files or whole folders.
- Ask 3 or 4 short questions per round with ready answers the owner can tap, not many small questions.
- Do not read a file twice in one chat. Do not paste code back; say what changed.
- Prefer a small edit to rewriting a file. Run the tests that touch the change while working, the full suite before pushing.
- Before a big read or a big build, say what it will cost and ask.

## If the AI forgets

The owner can paste: *"Re-read playbook/INTRO.md and tell me which rule you just skipped."*
