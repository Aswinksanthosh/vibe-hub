# Build routine: ask, plan, build, test, review, ship

For any change bigger than a one-line fix. Keep the plan in files, not only in the chat, so a new chat can continue.

1. **Ask first (short rounds).** 3 or 4 questions with tap-able answers: what is the goal, who uses it, what must not break, what is "done". Stop when the answers are clear. Do not ask what you can read in `context.md`.
2. **Spec.** Write 5 to 10 plain lines in `context.md`: what changes, what does not, the risks, how we will know it works.
3. **Plan.** A short numbered list of small steps. Wait for the owner's yes if it touches data, logins, paid services or other people's code.
4. **Build in small steps.** One step, run it, then the next. Prefer a small edit to a rewrite. One branch only: `main`.
5. **Test.** Run the project's own tests while working and the full suite before pushing. For UI, follow `playbook/DESIGN-STANDARD.md`. Reproduce a bug first, then show the same check passing.
6. **Review.** Read your own diff once: secrets, personal data, silent errors, dead code, big files. Use `playbook/templates/HEALTH-CHECK.md`.
7. **Ship.** Update `context.md`, commit, push to `main`, check CI. End with the safety notes in plain words and what you could not check.
8. **Hand over.** If the chat is long, write what is done and what is next into `context.md` so the next AI starts clean.
