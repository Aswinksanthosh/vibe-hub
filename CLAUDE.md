# vibe-hub: notes for Claude

The owner vibe-codes from a phone and wants short answers, few tokens, and questions before big builds. This project is the phone page that pulls GitHub changes onto the laptop (one button per project).

- Plain Node 20+, no npm packages, no build step. Page rules (tested): no inline script/style, text only via `textContent`.
- Phones may only name a project from the list the hub found; never use a phone-supplied string as a path. Pull is `--ff-only` only. Keep it that way.
- `*.cmd` files stay ASCII with CRLF. `src/auth.mjs`, `net.mjs`, `fsutil.mjs`, `qr.mjs`, `vendor/qrcode.mjs` come from the owner's RemotePc repo; credit in `THIRD-PARTY.md`. Never edit `src/vendor/qrcode.mjs`.
- Run `node --test` before pushing. The PowerShell installer cannot be run on Linux, so say plainly when a change to it is untested.
- The owner does not want RemotePc itself changed from here (another chat owns it).
