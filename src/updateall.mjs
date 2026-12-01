/**
 * "Restart everything" (or the same for ONE project): pull the newest code of every project, update Remote PC with its own updater, restart the
 * programs, and the hub itself last. It runs in the background and writes its progress to a file, so the phone can
 * keep watching it even while the hub restarts. Every command is a fixed one; the phone only presses the button.
 *
 *  1. git pull --ff-only in every project (never overwrites your own unsaved work)
 *  2. Remote PC runs from its OWN installed copy, so its own updater (the one its Update button uses) is run
 *  3. restart Remote TV, Vibe Edit (and Remote PC, only if its updater did not already restart it)
 *  4. restart this hub (it comes back by itself)
 * Tailscale and the admin helper are not touched (the admin helper needs Install.cmd to load new code; a note says so).
 */

import { spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { readJson, writeAtomic } from './fsutil.mjs'

const ADMIN_FILES = (f) => f.startsWith('admin/') || f === 'bin/admin-agent.mjs' || f === 'src/shell.mjs'

/** The folder of the cloned Remote PC project (the one with its updater), or null. */
export function findRemotePc(root, names) {
  for (const n of names) {
    try {
      const dir = join(root, n)
      if (existsSync(join(dir, 'bin', 'update.mjs')) && JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).name === 'remortstartpc') return dir
    } catch {
      // not it
    }
  }
  return null
}

/** Runs a node script in a folder and returns { ok, out }. A script path from this program's own folder scan, never from a phone. */
export function runNode(script, cwd, timeoutMs = 180_000) {
  return new Promise((resolve) => {
    let out = ''
    let done = false
    const finish = (ok) => {
      if (!done) {
        done = true
        clearTimeout(timer)
        resolve({ ok, out: out.split(/\r?\n/).filter(Boolean).slice(-4).join('\n').slice(0, 300) })
      }
    }
    const p = spawn(process.execPath, [script], { cwd, windowsHide: true, env: { ...process.env, HYPERFRAMES_NO_TELEMETRY: '1' } })
    const timer = setTimeout(() => {
      p.kill()
      out += '\nTook too long and was stopped.'
      finish(false)
    }, timeoutMs)
    timer.unref?.()
    p.stdout.on('data', (d) => (out = (out + d).slice(-3000)))
    p.stderr.on('data', (d) => (out = (out + d).slice(-3000)))
    p.on('error', (e) => {
      out += e.message
      finish(false)
    })
    p.on('close', (code) => finish(code === 0))
  })
}

export function createUpdateAll({ names, pull, selfPull = null, remotePc, run = runNode, services, statePath, selfName = '', serviceOf = () => null, now = Date.now, log = () => {} }) {
  let state = readJson(statePath, null)
  if (state?.running) {
    // A previous run was cut off (the hub or the laptop stopped): do not show "working" forever.
    state.running = false
    state.done = true
    state.steps.push({ label: 'Interrupted', status: 'failed', message: 'The hub stopped before this finished. Press the button again.' })
  }
  let running = false

  const save = () => writeAtomic(statePath, `${JSON.stringify(state)}\n`)
  const step = (label) => {
    const s = { label, status: 'running', message: '' }
    state.steps.push(s)
    save()
    return (status, message = '') => {
      s.status = status
      s.message = message
      save()
    }
  }

  const LABEL = { remotepc: 'Remote PC', remotetv: 'Remote TV', vibeedit: 'Vibe Edit', hub: 'Vibe Hub' }

  /**
   * opts.only = one project's folder name: do it for that project alone (pull it, then restart its program).
   * opts.pull = false: only restart (no pull). With no `only` it is the whole "Restart everything".
   */
  async function go(opts = {}) {
    const only = opts.only || ''
    const doPull = opts.pull !== false
    const notes = []
    let remotePcHandled = false
    const svc = only ? serviceOf(only) : null // the program this project runs as, if any

    if (doPull) {
      for (const name of only ? names().filter((n) => n === only) : names()) {
        const done = step(`Pull ${name}`)
        let r
        try {
          r = await pull(name)
        } catch (e) {
          r = { ok: false, message: e.message }
        }
        done(r.ok ? 'ok' : 'failed', r.ok ? (r.changed ? 'Updated.' : 'Already up to date.') : r.message)
        if (r.ok && r.changed && name === selfName && (r.files ?? []).some(ADMIN_FILES)) notes.push('The admin helper has new code. Run vibe-hub\'s Install.cmd once on the laptop to load it (only an administrator can restart it).')
      }
      // The hub's own folder is always pulled, even when it is not inside the projects folder (otherwise it could never update itself).
      if (!only && selfPull && selfName && !names().includes(selfName)) {
        const done = step(`Pull ${selfName}`)
        let r
        try {
          r = await selfPull()
        } catch (e) {
          r = { ok: false, message: e.message }
        }
        done(r.ok ? 'ok' : 'failed', r.ok ? (r.changed ? 'Updated.' : 'Already up to date.') : r.message)
        if (r.ok && r.changed && (r.files ?? []).some(ADMIN_FILES)) notes.push('The admin helper has new code. Run vibe-hub\'s Install.cmd once on the laptop to load it (only an administrator can restart it).')
      }
      // Remote PC runs from its own installed copy, so it is updated with its own updater (which also restarts it).
      if (!only || svc === 'remotepc') {
        const dir = remotePc()
        const upd = step('Update Remote PC (its own updater)')
        if (!dir) upd('skipped', 'The Remote PC folder was not found next to the other projects.')
        else {
          const r = await run(join(dir, 'bin', 'update.mjs'), dir)
          remotePcHandled = r.ok
          upd(r.ok ? 'ok' : 'failed', r.ok ? (r.out || 'Done.') : r.out || 'Its updater failed.')
        }
      }
    }

    let others
    if (only) others = svc && svc !== 'hub' && !remotePcHandled ? [svc] : []
    else others = ['remotetv', 'vibeedit', ...(remotePcHandled ? [] : ['remotepc'])]
    if (others.length) {
      const restarted = await services.restartMany(others)
      if (restarted.error) step('Restart programs')('failed', restarted.error)
      else for (const r of restarted.results) step(`Restart ${LABEL[r.id] ?? r.id}`)(r.ok ? 'ok' : 'failed', r.message)
    }
    if (remotePcHandled) step('Restart Remote PC')('ok', 'Its updater restarted it.')
    if (only && !svc) step('Restart')('skipped', 'This project is not a program that runs in the background, so there is nothing to restart.')

    state.notes = notes
    const restartsHub = !only || svc === 'hub'
    if (restartsHub) step('Restart Vibe Hub (this page reloads in a few seconds)')('ok', 'Restarting now.')
    state.done = true
    state.finishedAt = now()
    save()
    log(`update-all${only ? ` (${only})` : ''} done: ${state.steps.map((x) => `${x.label}=${x.status}`).join(', ')}\n`)
    if (restartsHub) {
      const self = await services.restartMany(['hub'])
      if (self.selfRestart) services.restartSelf()
    }
  }

  /** Starts it in the background. Returns { error } if one is already running, or if `only` is not a project. */
  function start(opts = {}) {
    if (running) return { error: 'Already running.' }
    if (opts.only && !names().includes(opts.only)) return { error: 'Unknown project.' }
    running = true
    state = { running: true, startedAt: now(), done: false, only: opts.only || '', steps: [], notes: [] }
    save()
    go(opts)
      .catch((e) => {
        const s = step('Unexpected problem')
        s('failed', String(e.message).slice(0, 200))
        state.done = true
        save()
      })
      .finally(() => {
        running = false
        state.running = false
        save()
      })
    return { started: true }
  }

  return { start, status: () => state }
}
