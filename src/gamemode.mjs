/**
 * Bazzite (Linux): stop and start the login screen (sddm), which is what runs Steam's Gaming Mode (the big screen on the TV).
 *
 * Why: Gaming Mode boots by itself and draws on the TV. With no TV plugged in, Steam is running there, hidden, and the desktop's Steam
 * only talks to that hidden one. Stopping sddm frees it, then the desktop (and its Steam) can be started on the laptop screen.
 * Nothing is saved: the next boot starts Gaming Mode as before.
 *
 * Fixed commands only (`systemctl --no-ask-password start|stop sddm.service`); the phone sends no text at all. Changing a system
 * service needs permission, which comes from ONE polkit rule (linux/allow-gaming-switch.sh) that allows exactly start and stop of sddm.service
 * for the hub's own user, nothing else. Untested on a real Bazzite (only with a pretend `systemctl`).
 */

const UNIT = 'sddm.service'
const DESK = 'vibehub-desktop.service' // written by linux/allow-gaming-switch.sh: the KDE desktop on the laptop screen; it Conflicts with sddm, so each start stops the other

export function createGameMode({ run, platform = process.platform, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), settle = 8000 }) {
  const linux = platform === 'linux'
  let busy = false

  async function status() {
    if (!linux) return { supported: false, reason: 'Only on Linux (Bazzite).' }
    const v = await run('systemctl', ['--version'])
    if (!v.ok) return { supported: false, reason: 'This computer has no systemctl.' }
    const c = await run('systemctl', ['cat', UNIT])
    if (!c.ok) return { supported: false, reason: 'This Linux has no sddm login screen, so there is no Gaming Mode to switch.' }
    const a = await run('systemctl', ['is-active', UNIT])
    const state = String(a.out).trim().split('\n')[0] || (a.ok ? 'active' : 'unknown')
    const d = await run('systemctl', ['cat', DESK])
    let desktop = { installed: false, active: false }
    if (d.ok) {
      const da = await run('systemctl', ['is-active', DESK])
      desktop = { installed: true, active: String(da.out).trim().split('\n')[0] === 'active' }
    }
    return { supported: true, active: state === 'active', state, desktop }
  }

  const explain = (text) =>
    /authenticat|polkit|not authorized|access denied|permission/i.test(text)
      ? 'The hub is not allowed to do this yet. Run once in the Bazzite terminal, in the vibe-hub folder:  bash linux/allow-gaming-switch.sh'
      : `Could not do it. ${String(text).trim().split('\n').slice(-2).join(' ') || 'No details.'}`

  async function change(verb) {
    const before = await status()
    if (!before.supported) return { error: before.reason }
    if (busy) return { error: 'Busy. Try again in a few seconds.' }
    if (verb === 'stop' && !before.active) return { ...before, message: 'Gaming Mode is already stopped.' }
    if (verb === 'start' && before.active) return { ...before, message: 'Gaming Mode is already running.' }
    busy = true
    try {
      const r = await run('systemctl', ['--no-ask-password', verb, UNIT], 40_000)
      if (!r.ok) return { error: explain(`${r.err}\n${r.out}`) }
      const after = await status()
      return { ...after, message: verb === 'stop' ? 'Gaming Mode is stopped. Now start the desktop on the laptop (Ctrl+Alt+F3, log in, dbus-run-session startplasma-wayland).' : 'Gaming Mode is starting. It shows on the TV when it is plugged in.' }
    } finally {
      busy = false
    }
  }

  const SETUP_AGAIN = 'The one-tap desktop is not set up yet. Run once in the Bazzite terminal, in the vibe-hub folder:  bash linux/allow-gaming-switch.sh'

  /** One tap: Gaming Mode off, KDE desktop on the laptop screen. If the desktop does not stay up, Gaming Mode is started again so the phone is never left with no screen. */
  async function toLaptop() {
    const before = await status()
    if (!before.supported) return { error: before.reason }
    if (!before.desktop.installed) return { error: SETUP_AGAIN }
    if (before.desktop.active) return { ...before, message: 'The desktop is already running on the laptop screen.' }
    if (busy) return { error: 'Busy. Try again in a few seconds.' }
    busy = true
    try {
      const r = await run('systemctl', ['--no-ask-password', 'start', DESK], 40_000)
      if (!r.ok) return { error: explain(`${r.err}\n${r.out}`) }
      await sleep(settle)
      const after = await status()
      if (!after.desktop.active) {
        await run('systemctl', ['--no-ask-password', 'start', UNIT], 40_000)
        return { error: 'The desktop did not stay up, so Gaming Mode was started again. To see why, run on Bazzite:  journalctl -u vibehub-desktop.service -n 30 --no-pager' }
      }
      return { ...after, message: 'The desktop is starting on the laptop screen. Steam opens there from the menu.' }
    } finally {
      busy = false
    }
  }

  /** One tap back: the desktop off, Gaming Mode on (the TV when it is plugged in). */
  const toTv = () => change('start')

  return { status, stop: () => change('stop'), start: () => change('start'), laptop: toLaptop, tv: toTv }
}
