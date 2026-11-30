/**
 * Away mode: one switch for "I am out, the laptop is closed in a bag and I use it from the phone".
 * ON  = closing the lid does nothing, never sleep, screen off after a few minutes, Windows "Efficiency" power mode,
 *       NVIDIA graphics card off (through RemotePc's own locked admin task).
 * OFF = every one of those put back exactly as it was before (the old values are saved in a file first).
 * A timer ends it by itself. Because Windows keeps these settings across restarts, the plan is kept in a file: if the laptop
 * or the hub was off when the timer ran out, the next start of the hub restores everything.
 * All commands go through `run(file, args)` and are fixed constants; the phone only picks a duration and a screen time.
 */

import { readJson, writeAtomic } from './fsutil.mjs'
import { psEncoded } from './services.mjs'

export const AWAY_HOURS = [1, 2, 3, 5, 6, 12, 24, 48]
export const SCREEN_MINUTES = [1, 2, 3, 5, 10]
export const GPU_OFF_TASK = 'RemotePc-GPU-Off'
export const GPU_ON_TASK = 'RemotePc-GPU-On'
const OVERLAY = { 'OVERLAY_SCHEME_MIN': '961cc777-2547-4f9d-8174-7d86181b8a7a', 'OVERLAY_SCHEME_NONE': '00000000-0000-0000-0000-000000000000', 'OVERLAY_SCHEME_MAX': 'ded574b5-45a0-4f42-8737-46345c09c238' }
const OVERLAY_NAME = { OVERLAY_SCHEME_MIN: 'Efficiency', OVERLAY_SCHEME_NONE: 'Balanced', OVERLAY_SCHEME_MAX: 'Performance' }
const GPU_LIST = String.raw`Get-PnpDevice -Class Display -ErrorAction SilentlyContinue | ForEach-Object { 'GPU' + [char]9 + $_.FriendlyName + [char]9 + $_.Status }`
const BATTERY = String.raw`Get-CimInstance Win32_Battery -ErrorAction SilentlyContinue | ForEach-Object { 'BAT' + [char]9 + $_.EstimatedChargeRemaining + [char]9 + $_.BatteryStatus }`

/** The setting each knob lives in (powercfg sub-group and setting names work in every language of Windows). */
const KNOBS = {
  lid: { alias: ['SUB_BUTTONS', 'LIDACTION'], guid: ['4f971e89-eebd-4455-a8de-9e59040e7347', '5ca83367-6e45-459f-a27b-476b1d01c936'] }, // 0 = do nothing, 1 = sleep
  sleep: { alias: ['SUB_SLEEP', 'STANDBYIDLE'], guid: ['238c9fa8-0aad-41ed-83f4-97be242c8f20', '29f6c1db-86da-48c5-9fdb-f2b67b1f44da'] }, // seconds, 0 = never
  screen: { alias: ['SUB_VIDEO', 'VIDEOIDLE'], guid: ['7516b95f-f776-4464-8c53-06167f40cc99', '3c0bc021-c8a8-4e07-a973-6b14cbcb2b7e'] }, // seconds, 0 = never
}

/** "Current AC/DC Power Setting Index: 0x..." -> { ac, dc } (the last two numbers). */
export function parseIndexes(text) {
  const hex = [...String(text).matchAll(/0x[0-9a-f]{8}/gi)].map((m) => Number.parseInt(m[0], 16))
  return hex.length >= 2 ? { ac: hex.at(-2), dc: hex.at(-1) } : null
}

export function parseGpu(text) {
  const gpus = String(text).split(/\r?\n/).filter((l) => l.startsWith('GPU\t')).map((l) => {
    const [, name = '', status = ''] = l.split('\t')
    return { name: name.trim(), on: status.trim() === 'OK' }
  })
  const nv = gpus.find((g) => /nvidia/i.test(g.name))
  return { present: Boolean(nv), on: nv ? nv.on : null, others: gpus.filter((g) => g !== nv).length }
}

export function parseBattery(text) {
  const l = String(text).split(/\r?\n/).find((x) => x.startsWith('BAT\t'))
  if (!l) return null
  const [, pct, status] = l.split('\t')
  return { percent: Number(pct), pluggedIn: Number(status) !== 1 }
}

export function parseOverlay(text) {
  const g = /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i.exec(String(text))?.[1]?.toLowerCase()
  if (!g) return null
  return Object.entries(OVERLAY).find(([, v]) => v === g)?.[0] ?? 'OVERLAY_SCHEME_NONE'
}

export function createAway({ run, platform = process.platform, now = Date.now, statePath, log = () => {}, setTimer = setTimeout, clearTimer = clearTimeout, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  let timer = null
  let busy = false
  const win = platform === 'win32'
  const ps = (script) => run('powershell.exe', psEncoded(script))
  const load = () => {
    const s = readJson(statePath, null)
    return s && s.active === true && s.previous ? s : null
  }

  const why = {} // knob -> why it could not be read (shown on the phone instead of a bare "?")
  const form = {} // knob -> 'alias' or 'guid': the way that worked, used again for setting it
  async function readKnob(name) {
    const k = KNOBS[name]
    for (const f of ['alias', 'guid']) {
      const r = await run('powercfg.exe', ['/query', 'SCHEME_CURRENT', ...k[f]])
      const got = r.ok ? parseIndexes(r.out) : null
      if (got) {
        form[name] = f
        delete why[name]
        return got
      }
      why[name] = (r.ok ? 'Windows did not return a number for it' : r.err || r.out || 'powercfg failed').replace(/\s+/g, ' ').slice(0, 140)
    }
    return null
  }
  const gpu = async () => parseGpu((await ps(GPU_LIST)).out)

  /** Everything the mode changes, as it is right now. */
  async function readAll() {
    const [lid, sleepT, screen, ov, g, bat] = await Promise.all([
      readKnob('lid'), readKnob('sleep'), readKnob('screen'),
      run('reg.exe', ['query', 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Power\\User\\PowerSchemes', '/v', 'ActiveOverlayAcPowerScheme']),
      gpu(), ps(BATTERY),
    ])
    return { lid, sleep: sleepT, screen, overlay: ov.ok ? parseOverlay(ov.out) : null, gpu: g, battery: parseBattery(bat.out) }
  }

  const setKnob = async (name, ac, dc) => {
    const k = KNOBS[name][form[name] ?? 'alias']
    const a = await run('powercfg.exe', ['/setacvalueindex', 'SCHEME_CURRENT', ...k, String(ac)])
    const d = await run('powercfg.exe', ['/setdcvalueindex', 'SCHEME_CURRENT', ...k, String(dc)])
    return a.ok && d.ok ? { ok: true } : { ok: false, message: (a.err || d.err || 'powercfg refused').slice(0, 160) }
  }

  async function gpuSwitch(wantOn) {
    const before = await gpu()
    if (!before.present) return { ok: true, message: 'No NVIDIA card found.' }
    if (before.on === wantOn) return { ok: true, message: wantOn ? 'Already on.' : 'Already off.' }
    if (!wantOn && before.others === 0) return { ok: false, message: 'Skipped: there is no other graphics adapter, so turning NVIDIA off could leave no picture.' }
    const task = wantOn ? GPU_ON_TASK : GPU_OFF_TASK
    const q = await run('schtasks.exe', ['/query', '/tn', task])
    if (!q.ok) return { ok: false, message: `RemotePc's NVIDIA switch is not set up. Run RemotePc's Admin-Setup.cmd once on the laptop.` }
    const r = await run('schtasks.exe', ['/run', '/tn', task])
    if (!r.ok) return { ok: false, message: (r.err || 'Could not start the task.').slice(0, 160) }
    for (let i = 0; i < 6; i++) {
      await sleep(1000)
      if ((await gpu()).on === wantOn) return { ok: true, message: wantOn ? 'Turned on.' : 'Turned off.' }
    }
    return { ok: false, message: 'Asked Windows, but the card did not change yet. Check again in a minute.' }
  }

  async function apply(screenMinutes, prev, gpuOff) {
    const steps = []
    const step = async (label, fn) => {
      let r
      try {
        r = await fn()
      } catch (e) {
        r = { ok: false, message: e.message }
      }
      steps.push({ label, ...r })
    }
    // Never change a setting that could not be read: it could not be put back afterwards.
    const guarded = (name, fn) => () => (prev[name] ? fn() : { ok: false, message: `Skipped: could not read the current setting, so it could not be put back safely. (${why[name] ?? 'unknown reason'})` })
    await step('Closing the lid does nothing', guarded('lid', () => setKnob('lid', 0, 0)))
    await step('Never sleep', guarded('sleep', () => setKnob('sleep', 0, 0)))
    await step(`Screen off after ${screenMinutes} min`, guarded('screen', () => setKnob('screen', screenMinutes * 60, screenMinutes * 60)))
    await step('Windows power mode: Efficiency', async () => {
      const r = await run('powercfg.exe', ['/overlaysetactive', 'OVERLAY_SCHEME_MIN'])
      return r.ok ? { ok: true } : { ok: false, message: (r.err || 'refused').slice(0, 160) }
    })
    if (gpuOff) await step('NVIDIA graphics card off', () => gpuSwitch(false))
    else steps.push({ label: 'NVIDIA graphics card left as it is', ok: true })
    await run('powercfg.exe', ['/setactive', 'SCHEME_CURRENT']) // makes the changed values take effect now
    return steps
  }

  async function restore(prev, touchedGpu) {
    const steps = []
    const step = async (label, fn) => {
      let r
      try {
        r = await fn()
      } catch (e) {
        r = { ok: false, message: e.message }
      }
      steps.push({ label, ...r })
    }
    for (const [name, label] of [['lid', 'Lid action restored'], ['sleep', 'Sleep timer restored'], ['screen', 'Screen timer restored']]) {
      await step(label, async () => (prev[name] ? setKnob(name, prev[name].ac, prev[name].dc) : { ok: true, message: 'Was never changed (it could not be read).' }))
    }
    await step(`Windows power mode: ${OVERLAY_NAME[prev.overlay] ?? 'Balanced'}`, async () => {
      const r = await run('powercfg.exe', ['/overlaysetactive', OVERLAY[prev.overlay] ? prev.overlay : 'OVERLAY_SCHEME_NONE'])
      return r.ok ? { ok: true } : { ok: false, message: (r.err || 'refused').slice(0, 160) }
    })
    if (touchedGpu && prev.gpu?.present && prev.gpu.on === true) await step('NVIDIA graphics card on again', () => gpuSwitch(true))
    else steps.push({ label: 'NVIDIA graphics card left as it was', ok: true })
    await run('powercfg.exe', ['/setactive', 'SCHEME_CURRENT'])
    return steps
  }

  function schedule(until) {
    clearTimer(timer)
    const ms = Math.max(1000, until - now())
    timer = setTimer(() => stop('timer ended').catch(() => {}), ms)
    timer.unref?.()
  }

  async function start(hours, screenMinutes = 2, gpuOff = false) {
    if (!win) return { error: 'Away mode only works on the Windows laptop.' }
    const h = Number(hours)
    const sm = Number(screenMinutes)
    if (!AWAY_HOURS.includes(h)) return { error: `Choose one of: ${AWAY_HOURS.join(', ')} hours.` }
    if (!SCREEN_MINUTES.includes(sm)) return { error: `Screen time: ${SCREEN_MINUTES.join(', ')} minutes.` }
    if (busy) return { error: 'Busy: wait a few seconds.' }
    busy = true
    try {
      const existing = load()
      const previous = existing ? existing.previous : await readAll() // the FIRST values are the ones to come back to
      const touchedGpu = Boolean(existing?.touchedGpu) || gpuOff === true
      const steps = await apply(sm, previous, gpuOff === true)
      const until = now() + h * 3_600_000
      writeAtomic(statePath, `${JSON.stringify({ active: true, startedAt: now(), until, screenMinutes: sm, previous, steps, touchedGpu })}\n`)
      schedule(until)
      log(`away ON for ${h} h: ${steps.map((s) => `${s.label}=${s.ok ? 'ok' : 'FAILED'}`).join(', ')}\n`)
      return { until, steps }
    } finally {
      busy = false
    }
  }

  async function stop(why = 'turned off from the phone') {
    if (!win) return { error: 'Away mode only works on the Windows laptop.' }
    if (busy) return { error: 'Busy: wait a few seconds.' }
    busy = true
    try {
      const s = load()
      clearTimer(timer)
      if (!s) return { steps: [], message: 'Away mode was not on.' }
      const steps = await restore(s.previous, s.touchedGpu === true)
      writeAtomic(statePath, `${JSON.stringify({ active: false, endedAt: now(), why })}\n`)
      log(`away OFF (${why}): ${steps.map((x) => `${x.label}=${x.ok ? 'ok' : 'FAILED'}`).join(', ')}\n`)
      return { steps }
    } finally {
      busy = false
    }
  }

  /** Called when the hub starts: the timer may have run out while the laptop or the hub was off. */
  async function resume() {
    if (!win) return
    const s = load()
    if (!s) return
    if (now() >= s.until) await stop('timer ended while the laptop or the hub was off')
    else schedule(s.until)
  }

  /** The separate NVIDIA button: turn the card on or off by hand (through RemotePc's admin tasks). */
  async function setGpu(wantOn) {
    if (!win) return { error: 'Only works on the Windows laptop.' }
    if (busy) return { error: 'Busy: wait a few seconds.' }
    busy = true
    try {
      const r = await gpuSwitch(wantOn === true)
      const g = await gpu()
      log(`NVIDIA ${wantOn ? 'on' : 'off'} by hand: ${r.ok ? 'ok' : `FAILED ${r.message}`}\n`)
      return { ...r, gpu: g.present ? (g.on ? 'on' : 'off') : 'none' }
    } finally {
      busy = false
    }
  }

  async function status() {
    if (!win) return { supported: false }
    const s = load()
    const cur = await readAll()
    return {
      supported: true,
      active: Boolean(s),
      until: s ? s.until : 0,
      steps: s ? s.steps : [],
      current: {
        lid: cur.lid ? (cur.lid.ac === 0 && cur.lid.dc === 0 ? 'does nothing' : 'puts it to sleep') : null,
        lidWhy: cur.lid ? '' : why.lid ?? '',
        sleepMinutes: cur.sleep ? Math.round(Math.max(cur.sleep.ac, cur.sleep.dc) / 60) : null,
        screenMinutes: cur.screen ? Math.round(cur.screen.ac / 60) : null,
        overlay: OVERLAY_NAME[cur.overlay] ?? null,
        gpu: cur.gpu.present ? (cur.gpu.on ? 'on' : 'off') : 'none',
        battery: cur.battery,
      },
    }
  }

  return { start, stop, status, setGpu, resume, hours: AWAY_HOURS, screen: SCREEN_MINUTES }
}
