/**
 * Restarting the background programs from the phone: Remote PC, Remote TV, this hub, and Tailscale.
 * The phone only sends an id from the fixed list below; every command is built from these constants, never from phone text.
 * Each program is a Windows scheduled task (started hidden at sign-in) with its own launcher, so a restart is:
 * stop the task, end the program that can be left behind, start the task. Tailscale is a Windows service that needs
 * administrator rights, so install.ps1 prepares one locked task that only restarts it.
 */

import { execFile } from 'node:child_process'
import { connect } from 'node:net'

export const TAILSCALE_TASK = 'VibeHubRestartTailscale'

/** `match` is a regular expression for the program's command line. `port` is where its phone page listens. */
export const SERVICES = [
  { id: 'remotepc', name: 'Remote PC', kind: 'task', task: 'RemortStartPc', port: 8791, match: 'remortstartpc.*remote\\.mjs' },
  { id: 'remotetv', name: 'Remote TV', kind: 'task', task: 'RemoteTv', port: 8793, match: 'remotetv\\.mjs' },
  { id: 'hub', name: 'Vibe Hub', kind: 'self', task: 'VibeHub', port: 8800, match: 'bin.hub\\.mjs' },
  { id: 'tailscale', name: 'Tailscale', kind: 'tailscale', service: 'Tailscale' },
]
/** Restarted by "Restart apps", in this order (the hub itself last). Tailscale is separate: restarting it drops the phone's connection. */
export const APP_ORDER = ['remotepc', 'remotetv', 'hub']

const SAFE = /^[\w .\\*-]+$/
const psQuote = (s) => `'${String(s).replace(/'/g, "''")}'`
export const psEncoded = (script) => ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')]

export function restartScript(svc) {
  if (!SAFE.test(svc.task) || !SAFE.test(svc.match)) throw new Error('Unsafe service settings.')
  return `$ErrorActionPreference = 'Continue'
Stop-ScheduledTask -TaskName ${psQuote(svc.task)} -ErrorAction SilentlyContinue
# Stopping the task can leave the program running: end it so the new copy can use the port.
Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" -ErrorAction SilentlyContinue | Where-Object { $_.CommandLine -match ${psQuote(svc.match)} } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Start-Sleep -Seconds 2
Start-ScheduledTask -TaskName ${psQuote(svc.task)}`
}

export const realRun = (file, args, timeout = 30_000) =>
  new Promise((resolve) => execFile(file, args, { timeout, windowsHide: true }, (err, stdout, stderr) => resolve({ ok: !err, out: String(stdout).trim(), err: String(stderr).trim() || (err ? String(err.message) : '') })))

export const realProbe = (port, timeout = 800) =>
  new Promise((resolve) => {
    const s = connect({ port, host: '127.0.0.1' })
    const done = (v) => {
      s.destroy()
      resolve(v)
    }
    s.setTimeout(timeout, () => done(false))
    s.on('connect', () => done(true))
    s.on('error', () => done(false))
  })

export function createServices({ run = realRun, probe = realProbe, platform = process.platform, ports = {}, exit = (c) => process.exit(c), sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  const list = SERVICES.map((s) => ({ ...s, port: ports[s.id] ?? s.port }))
  const byId = (id) => list.find((s) => s.id === String(id))
  let busy = false

  async function status(s) {
    const base = { id: s.id, name: s.name }
    if (s.kind === 'tailscale') {
      const q = await run('sc.exe', ['query', s.service])
      return { ...base, installed: q.ok, running: q.ok && /RUNNING/.test(q.out) }
    }
    const [q, up] = await Promise.all([run('schtasks.exe', ['/query', '/tn', s.task]), probe(s.port)])
    return { ...base, installed: q.ok || up, running: up }
  }

  const state = async () => ({ supported: platform === 'win32', services: platform === 'win32' ? await Promise.all(list.map(status)) : [] })

  async function waitUp(port, tries = 12) {
    for (let i = 0; i < tries; i++) {
      if (await probe(port)) return true
      await sleep(1000)
    }
    return false
  }

  /** Restarts one program. The hub restarts itself last: the answer goes out first, then it exits and its launcher starts it again. */
  async function restart(id) {
    const s = byId(id)
    if (!s) return { id: String(id), ok: false, message: 'Unknown service.' }
    if (platform !== 'win32') return { id: s.id, ok: false, message: 'Only works on Windows.' }
    if (s.kind === 'self') return { id: s.id, ok: true, message: 'Restarting. Reload this page in a few seconds.', self: true }
    if (s.kind === 'tailscale') {
      const r = await run('schtasks.exe', ['/run', '/tn', TAILSCALE_TASK])
      return r.ok
        ? { id: s.id, ok: true, message: 'Restarting Tailscale. The connection drops for about 20 seconds, then reload this page.' }
        : { id: s.id, ok: false, message: 'Not set up yet: run Install.cmd once more (it asks for administrator rights one time).' }
    }
    const q = await run('schtasks.exe', ['/query', '/tn', s.task])
    if (!q.ok) return { id: s.id, ok: false, message: `${s.name} is not installed on this laptop (no "${s.task}" task).` }
    const r = await run('powershell.exe', psEncoded(restartScript(s)), 60_000)
    if (!r.ok) return { id: s.id, ok: false, message: (r.err || 'Restart failed.').slice(0, 300) }
    return (await waitUp(s.port))
      ? { id: s.id, ok: true, message: 'Restarted and running.' }
      : { id: s.id, ok: false, message: 'Restarted, but it is not answering yet. Check again in a few seconds.' }
  }

  /** `guard` serialises restarts; `afterReply(fn)` lets the caller run the self-restart once the answer has been sent. */
  async function restartMany(ids) {
    if (busy) return { error: 'A restart is already running.' }
    busy = true
    try {
      const results = []
      for (const id of ids) results.push(await restart(id))
      return { results, selfRestart: results.some((r) => r.self) }
    } finally {
      busy = false
    }
  }

  return { state, restartMany, restartSelf: () => setTimeout(() => exit(75), 500).unref?.(), ids: () => list.map((s) => s.id) }
}
