# Playbook: notes, guide or fix list

Choose this for knowledge you want to keep: how-tos, fixes, setup notes, study guides.

## Shape
- Markdown files, one folder per topic, one README with a table that lists every file.
- Each fix note has the same parts: **Symptom**, **Cause**, **Fix** (copy-paste commands, one per block), **Undo**, **Date**, **What was not tested**.
- A "resume without AI" style: plain steps a beginner can follow, numbered, with the expected result after each step.

## Rules
- Public notes are generic. Anything personal (device names, usernames, addresses, boot or account IDs, other people's names) goes in the private vault, not here.
- Commands that need a placeholder show it clearly (`PASTE-YOUR-ID-HERE`) and say never to paste it as written.
- Say which shell a command is for (PowerShell, command prompt, Linux terminal). Do not mix them in one block.
- Put dates on facts that go stale (prices, versions, menus).
- Never store passwords or keys. Store only the names of secrets and where the real ones live.

## Run and test
- Read the notes once as a beginner: could they follow every step with no help?
- Try the commands on a spare system or in a read-only way first. Mark the ones you could not run.

## Pitfalls seen before
- A fix that "worked" once may only have hidden the problem: record the real cause, not only the symptom.
- Notes that grow forever become unreadable: split by topic and keep a short index.
