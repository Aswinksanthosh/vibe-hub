/**
 * Bazzite (Linux): power mode, sleep timer and battery charge limit, for the "Power" card in Settings.
 * (On Windows the same things live in the Remote PC tab, src/pc/actions.mjs.)
 *
 * The phone sends only a choice from a FIXED list (a mode name, a number of minutes, a percent); the hub maps it to one of a few fixed commands:
 *   - power mode:   `powerprofilesctl set power-saver|balanced|performance`
 *   - sleep timer:  `kwriteconfig6` on KDE's own power settings (powerdevilrc), then a best-effort reload
 *   - charge limit: `systemctl start vibehub-battery-limit@50|60|80|100.service`, a unit written by linux/allow-power-control.sh
 * Nothing is run as root by the hub; the permissions come from ONE polkit rule written by that script (it allows exactly those units and the
 * power-profile switch, for the hub's own user). Untested on a real Bazzite (only with pretend commands and files).
 */
import { readFileSync, readdirSync } from 'node:fs'

export const MODES = { saver: 'power-saver', balanced: 'balanced', turbo: 'performance' }
export const SLEEP_CHOICES = [5, 10, 15, 30, 60, 120, 180, 300, 0] // minutes, 0 = never
export const LIMITS = [50, 60, 80, 100]
const POWER_DIR = '/sys/class/power_supply'

const realSys = {
  ls: (dir) => {
    try {
      return readdirSync(dir)
    } catch {
      return []
    }
  },
  read: (file) => {
    try {
      return readFileSync(file, 'utf8').trim()
    } catch {
      return null
    }
  },
}

// Only a number, or a string of 1 to 3 digits, counts; '' and null must NOT become 0.
const toInt = (v) => (typeof v === 'number' ? v : typeof v === 'string' && /^\d{1,3}$/.test(v) ? Number(v) : Number.NaN)

const SETUP = 'The hub is not allowed to do this yet. Run once in the Bazzite terminal, in the vibe-hub folder:  bash linux/allow-power-control.sh'
const denied = (text) => /authenticat|polkit|not authorized|access denied|permission|not found|no such|could not be found/i.test(text)

export function createPower({ run, platform = process.platform, sys = realSys }) {
  const linux = platform === 'linux'
  let busy = false

  const battery = () => sys.ls(POWER_DIR).find((n) => /^BAT\d$/.test(n)) ?? null

  async function readMode() {
    const list = await run('powerprofilesctl', ['list'])
    if (!list.ok) return { available: false }
    const have = []
    for (const m of list.out.matchAll(/^\s*\*?\s*(power-saver|balanced|performance):/gm)) have.push(m[1])
    const cur = await run('powerprofilesctl', ['get'])
    const current = String(cur.out).trim()
    const key = Object.keys(MODES).find((k) => MODES[k] === current) ?? null
    return { available: true, current: key, have: Object.keys(MODES).filter((k) => have.includes(MODES[k])) }
  }

  async function readSleep() {
    const rd = (key) => run('kreadconfig6', ['--file', 'powerdevilrc', '--group', 'AC', '--group', 'SuspendAndShutdown', '--key', key, '--default', '-1'])
    const action = await rd('AutoSuspendAction')
    if (!action.ok) return { available: false }
    const secs = Number((await rd('AutoSuspendIdleTimeoutSec')).out)
    const act = String(action.out).trim()
    let minutes = null
    if (act === '0') minutes = 0
    else if (Number.isFinite(secs) && secs > 0) minutes = Math.round(secs / 60)
    return { available: true, minutes, choices: SLEEP_CHOICES }
  }

  async function readLimit() {
    const bat = battery()
    const value = bat ? sys.read(`${POWER_DIR}/${bat}/charge_control_end_threshold`) : null
    if (value === null || !/^\d{1,3}$/.test(value)) return { available: false }
    const setup = (await run('systemctl', ['cat', 'vibehub-battery-limit@.service'])).ok
    return { available: true, percent: Number(value), choices: LIMITS, setup }
  }

  async function status() {
    if (!linux) return { supported: false, reason: 'Only on Linux (Bazzite). On Windows these are in the Remote PC tab.' }
    const [mode, sleep, limit] = await Promise.all([readMode(), readSleep(), readLimit()])
    if (!mode.available && !sleep.available && !limit.available) return { supported: false, reason: 'No power controls found on this Linux.' }
    return { supported: true, mode, sleep, limit }
  }

  async function guard(fn) {
    if (!linux) return { error: 'Only on Linux (Bazzite).' }
    if (busy) return { error: 'Busy. Try again in a few seconds.' }
    busy = true
    try {
      return await fn()
    } finally {
      busy = false
    }
  }

  const done = async (message) => ({ ...(await status()), message })

  const setMode = (key) =>
    guard(async () => {
      if (typeof key !== 'string' || !Object.hasOwn(MODES, key)) return { error: 'Pick one of the three power modes.' }
      const m = await readMode()
      if (!m.available) return { error: 'This Linux has no power profile switch (powerprofilesctl).' }
      if (!m.have.includes(key)) return { error: 'This laptop does not offer that mode.' }
      const r = await run('powerprofilesctl', ['set', MODES[key]])
      if (!r.ok) return { error: denied(`${r.err}\n${r.out}`) ? SETUP : `Could not change it. ${String(r.err || r.out).trim().split('\n').slice(-1)[0] || ''}` }
      return done({ saver: 'Power saving mode.', balanced: 'Balanced mode.', turbo: 'Turbo (performance) mode.' }[key])
    })

  const setSleep = (minutes) =>
    guard(async () => {
      const n = toInt(minutes)
      if (!Number.isInteger(n) || !SLEEP_CHOICES.includes(n)) return { error: 'Pick one of the times in the list.' }
      if (!(await readSleep()).available) return { error: 'KDE power settings (kwriteconfig6) were not found, so the sleep timer cannot be set here.' }
      for (const group of ['AC', 'Battery']) {
        const w = (key, value) => run('kwriteconfig6', ['--file', 'powerdevilrc', '--group', group, '--group', 'SuspendAndShutdown', '--key', key, String(value)])
        const a = await w('AutoSuspendAction', n === 0 ? 0 : 1)
        const b = n === 0 ? { ok: true } : await w('AutoSuspendIdleTimeoutSec', n * 60)
        if (!a.ok || !b.ok) return { error: 'Could not write the KDE power settings.' }
      }
      // Best effort: ask KDE's power service to read the file again. If it does not, the new time applies after the next sign-in.
      await run('qdbus6', ['org.kde.Solid.PowerManagement', '/org/kde/Solid/PowerManagement', 'org.kde.Solid.PowerManagement.refreshStatus'])
      const back = await readSleep()
      if (back.minutes !== n) return { error: 'KDE did not keep the new time. Set it once in System Settings, Power Management.' }
      return done(n === 0 ? 'The laptop will not go to sleep by itself (KDE desktop only; Gaming Mode has its own setting).' : `Sleep after ${n >= 60 ? `${n / 60} hour${n === 60 ? '' : 's'}` : `${n} minutes`} (KDE desktop only; if it does not apply, sign out and in once).`)
    })

  const setLimit = (percent) =>
    guard(async () => {
      const n = toInt(percent)
      if (!Number.isInteger(n) || !LIMITS.includes(n)) return { error: 'Pick one of the charge limits in the list.' }
      const l = await readLimit()
      if (!l.available) return { error: 'This laptop has no battery charge limit.' }
      if (!l.setup) return { error: SETUP }
      const r = await run('systemctl', ['--no-ask-password', 'start', `vibehub-battery-limit@${n}.service`], 20_000)
      if (!r.ok) return { error: denied(`${r.err}\n${r.out}`) ? SETUP : `Could not set it. ${String(r.err || r.out).trim().split('\n').slice(-1)[0] || ''}` }
      const back = await readLimit()
      if (back.percent !== n) return { error: 'The laptop did not accept that limit.' }
      return done(n === 100 ? 'No charge limit (charges to 100 percent).' : `The battery will charge only up to ${n} percent, also after a restart.`)
    })

  return { status, mode: setMode, sleep: setSleep, limit: setLimit }
}
