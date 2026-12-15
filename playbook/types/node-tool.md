# Playbook: Node tool with a phone page (Windows)

Choose this when a program runs on the owner's laptop and a phone controls it.

## Shape
- Plain Node.js 20+, **no npm packages**, tests with `node --test`.
- Folders: `bin/` (entry points), `src/` (code), `src/web/` (the phone page), `test/`, `docs/`.
- The phone reaches the laptop over **Tailscale** (nothing opened to the internet). A QR code carries a per-phone key; a PIN is optional.
- Windows: `Install.cmd` calls `install.ps1`, which asks for administrator rights once. A scheduled task starts the program at sign-in. Uninstall removes everything the install added (files, tasks, shortcuts, firewall rules, settings).
- Include `bin/demo.mjs`: runs the whole thing with a pretend PC so it can be tried and screenshotted without Windows.

## Rules
- The phone sends only a **name from a fixed list** (plus values from fixed lists or numbers in range). Never a path, command or script.
- Admin rights: a locked scheduled task per action, each with ONE fixed command, started by name. Never accept admin input from the phone.
- Keys in the web address are a convenience, not a secret store: keep them out of logs and error messages.
- Updates download from a fixed release and verify a checksum. Keep a copy to roll back to.
- PowerShell scripts stay short; heavy logic lives in Node where it is tested.
- `.cmd` files are ASCII with CRLF. Add `.gitattributes` with `*.cmd -text` and a test that checks it.
- Page rules: no inline script or style; text via `textContent`; a test that checks every served file exists and every id used in scripts is in the HTML.

## Run and test
- `node --test` must pass before any push. Windows-only code cannot run on Linux: say plainly what was only tested against a pretend PC.
- Try it for real on the target laptop and a real phone before telling anyone to use it.

## Pitfalls seen before
- Two copies of the same code drift apart: pick one place and import from it.
- A restart button that only restarts when new files were pulled looks broken: add a separate "Restart" button.
- Hardware features (Bluetooth, GPU, TV) fail in ways a fake cannot show: add a Diagnostics page or log the owner can send you.
