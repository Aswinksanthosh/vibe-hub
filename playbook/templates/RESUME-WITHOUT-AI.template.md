# Resume {{PROJECT_NAME}} without any AI

For the day no AI tool is available. You need Git, a code editor (VS Code is free) and, for Node or Python projects, Node.js or Python.

## 1. Get it
`git clone {{REPO_URL}}` then open the folder in the editor.

## 2. Read, in this order
1. `README.md`: what it does.
2. `context.md`: what was decided and why.
3. {{MAIN_FILE}}: where the work happens.

## 3. Run it
{{RUN_STEPS}}

## 4. Check it works
{{TEST_COMMAND}} must finish with no failures.

## 5. Change something safely
1. `git pull`
2. Change ONE thing and save.
3. Run the test again.
4. `git add -A`, `git commit -m "what and why"`, `git push`.
5. Add one line to `context.md`.
To undo your last commit after pushing: `git revert HEAD`.

## 6. Where the backups are
{{BACKUP_LINE}}

## 7. What to learn next
{{TWO_OR_THREE_FREE_LINKS_OR_TOPICS}}
