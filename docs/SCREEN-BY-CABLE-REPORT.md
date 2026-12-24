# Report: Gaming Mode on the TV or the laptop screen, chosen by the HDMI cable

Written 2026-12-24. This explains how the screen switch finally worked, in plain words, including every mistake on the way.
Labels: **CONFIRMED** = a person saw it or a command printed it. **LIKELY** = fits all the facts but was not checked. **UNKNOWN** = not recorded.

## The goal
- The Bazzite laptop always starts **Gaming Mode** (Steam Big Picture). Nobody plays in the desktop.
- Only the **output screen** changes: HDMI cable plugged in = the TV; no cable = the laptop screen.
- "TV only" and "laptop screen only" both worked before. Switching **by itself** was the hard part.

## What worked (CONFIRMED on 2026-12-24)
A small boot script that looks at the HDMI cable **once, before the login screen**:
1. `bash linux/screen-by-cable.sh` installs a root service (`vibehub-pick-session.service`) that runs `/etc/vibehub/pick-session.sh` before `sddm`.
2. At boot it waits up to 8 seconds for an HDMI port that reads `connected` under `/sys/class/drm/`.
3. **Cable in:** it writes `/etc/environment.d/zz-vibehub-tv.conf` with `DRI_PRIME=1` and `OUTPUT_CONNECTOR=<connected port>,eDP-1,*`. Gaming Mode draws on the TV.
4. **No cable:** it removes that file. Gaming Mode draws on the laptop screen (confirmed 2026-12-23).
5. The Hub's own "Switch by itself" toggle stays **off**.
6. The choice happens **only at boot**: plug the cable in (TV on) before starting the laptop.

| Part | Why it matters | Status |
|---|---|---|
| Service installed and enabled | It was never installed for days (`--status` said `disabled`), so nothing ran | CONFIRMED |
| Real port name | On this laptop the TV port is `card0-HDMI-A-3` on the Nvidia card; the laptop panel `eDP-1` is on another card. A fixed `HDMI-A-1` in the first versions pointed at the wrong port | LIKELY the key fix |
| File only when the cable is in | Without the cable the file broke the laptop screen; without the file the TV flickered in an older test | CONFIRMED pattern |
| Hub toggle off | It stops `sddm` and opens a desktop on another terminal: a black screen | CONFIRMED |
| Cable in before boot | The script runs once | by design |

Not recorded: the exact content of `zz-vibehub-tv.conf` after the TV boot. To record it, on the laptop after a boot with the cable in:
```bash
cat /etc/environment.d/zz-vibehub-tv.conf
bash linux/screen-by-cable.sh --status
```

## Timeline
| Date | What happened |
|---|---|
| Aug 2026 | An older Bazzite build without the workaround file made the TV flicker; rolled back. |
| Nov to Dec | About 3 days to build the first TV setup (a `gamescope` config with `DRI_PRIME=1` and a fixed `OUTPUT_CONNECTOR`). TV worked. |
| Dec | A claim that the laptop panel does not work in Gaming Mode. It was never tested, and was later disproved. |
| Dec 17-18 | Turning Gaming Mode off from the phone gave a black screen; only a power-button reset helped. |
| Dec 18 | Boot script v1: cable = TV, no cable = KDE desktop. Worked, but the desktop was not wanted. |
| Dec 20 | Test with no workaround file and no cable: Gaming Mode on the laptop screen works. v2 written (Gaming Mode always; file only with the cable). |
| Dec 22 | Found the fixed `HDMI-A-1` was wrong for this laptop. `pick-session.sh` now reads the connected port. |
| Dec 23 | The service turned out to be `disabled`. A black screen came from the Hub toggle plus the desktop switch. Toggle off, script installed: laptop screen works. |
| Dec 24 | Cable in before boot: TV works. |

## Mistakes
By the AI helper:
1. Read "normal mode" as "desktop mode" and suggested desktop fixes about three times, after being told about ten times that Gaming Mode is always on. Cause: an old design note in the memory file contradicted the new rule. Fixed by deleting the old line and putting the rule at the top.
2. Built v1 with the wrong goal (desktop when there is no cable).
3. Wrote a fixed port name without checking this laptop.
4. Did not run `--status` first. The fix could not work because the service was never installed.
5. Left a risky control in the Hub (the "Switch by itself" toggle). It is off by default and now warns before it is turned on.
6. Wrote "TV dropped" in the notes after a black screen, which nobody asked for.
7. Repeated an untested claim as a fact until a real test disproved it.

Shared:
8. Too many changes at once (30 to 40 setups, 15+ hours). The rule "one change, then reboot and test" was not always followed.
9. No test record until Dec 20.
10. Two Steam instances: Bazzite starts Steam silently at login, and a second start (an autostart for Big Picture) took the request, so Big Picture stayed hidden.
11. The choice is made only at boot, which looks like a failure when the cable is plugged in later.

## Check, undo, rebuild
- Check: `bash linux/screen-by-cable.sh --status`. Dry run: `--print` (writes nothing).
- Undo: `bash linux/screen-by-cable.sh --remove`, then reboot.
- Black screen: pull the HDMI cable and reboot; hold the power button 10 seconds; run `--remove`; or pick the previous deployment (`rpm-ostree rollback`).
- Rebuild: `git pull`, `bash linux/screen-by-cable.sh`, reboot with the cable in, then `--status`.
- Never type a password into the phone Console; `sudo` commands are typed on the Bazzite keyboard.

## Lessons
- Write the rule once, at the top, and delete anything that contradicts it.
- First commands in a screen problem: `--status`, then `--print`.
- One change, one reboot, one row in the test table.
- Back up before editing, and keep the undo steps on one page.
