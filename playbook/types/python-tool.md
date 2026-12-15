# Playbook: Python tool

Choose this for a command-line tool or a small helper that processes files, data or media.

## Shape
- Python 3, **standard library first**. Extra packages go in `requirements.txt` with versions pinned.
- One entry file (for example `tool.py`) plus small modules. Settings in `config.json` or a similar file with a safe default. No secrets in it.
- Tests in `tests/`, run with `python -m unittest discover tests`.
- If a phone page is wanted, use the Node tool playbook for that part and keep Python as the worker.

## Rules
- Anything risky (money, deleting, sending) runs in a **dry or paper mode by default**. Real mode needs a clear, separate switch the owner turns on.
- Never write the owner's data, downloads or history into the repo: put them in a git-ignored folder (`out/`, `raw/`) or in the user's home folder.
- Read input as untrusted: check sizes and file types; never pass text from outside to a shell.
- Print short, plain errors with what to do next. No raw stack traces for expected problems.
- Keep a `CHECKLIST.md` when the tool has a routine ("run this three times a week").

## Run and test
- Run it on a tiny sample first, then on the real thing.
- State what was tested with fake data and what with real data.

## Pitfalls seen before
- Big downloads (speech or AI models) surprise people: say the size in the README.
- A third-party download tool breaks when a website changes: keep it updatable with one command.
- Scores or signals that look scientific are not advice: label them honestly.
