/**
 * Runs command lines and lets a phone watch them live. One job = one `cmd.exe /c` (or `sh -c` off Windows).
 * Output is kept in memory (the last 200 KB) and handed out from an offset, so a phone can poll for "what is new".
 * stdin is a pipe, not a real terminal: a prompt such as "Continue? (Y/N)" can be answered with `stdin()`,
 * but full-screen programs and password prompts do not work.
 */

import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'

const MAX_OUTPUT = 200_000
const MAX_KEPT = 30
const MAX_RUNNING = 3
const MAX_COMMAND = 4000
const MAX_INPUT = 500

export function createShell({ defaultDir, platform = process.platform, spawnFn = spawn, now = Date.now, maxRuntimeMs = 2 * 60 * 60_000 }) {
  const win = platform === 'win32'
  const jobs = new Map()
  const running = () => [...jobs.values()].filter((j) => j.status === 'running')

  function trim() {
    for (const [id, j] of jobs) {
      if (jobs.size <= MAX_KEPT) break
      if (j.status !== 'running') jobs.delete(id)
    }
  }

  function kill(id) {
    const j = jobs.get(String(id))
    if (!j || j.status !== 'running') return false
    j.killed = true
    try {
      if (win) spawnFn('taskkill', ['/pid', String(j.child.pid), '/t', '/f'], { windowsHide: true }).on('error', () => {})
      else process.kill(-j.child.pid, 'SIGKILL')
    } catch {
      try {
        j.child.kill('SIGKILL')
      } catch {
        // already gone
      }
    }
    return true
  }

  function start(command, dir) {
    const cmd = String(command ?? '').trim()
    if (!cmd) return { error: 'Type a command first.' }
    if (cmd.length > MAX_COMMAND) return { error: 'That command is too long.' }
    if (running().length >= MAX_RUNNING) return { error: `${MAX_RUNNING} commands are already running. Stop one first.` }
    const cwd = dir || defaultDir
    const job = { id: randomBytes(6).toString('hex'), command: cmd, dir: cwd, status: 'running', code: null, out: '', base: 0, started: now(), ended: 0, child: null, killed: false }
    const add = (text) => {
      job.out += text
      if (job.out.length > MAX_OUTPUT) {
        const cut = job.out.length - MAX_OUTPUT
        job.out = job.out.slice(cut)
        job.base += cut
      }
    }
    const env = { ...process.env, TERM: 'dumb' }
    try {
      job.child = win
        ? spawnFn('cmd.exe', ['/d', '/s', '/c', `"chcp 65001>nul & ${cmd}"`], { cwd, windowsHide: true, windowsVerbatimArguments: true, env })
        : spawnFn('/bin/sh', ['-c', cmd], { cwd, detached: true, env })
    } catch (e) {
      return { error: `Could not start: ${e.message}` }
    }
    jobs.set(job.id, job)
    trim()
    for (const s of [job.child.stdout, job.child.stderr]) {
      s?.setEncoding('utf8')
      s?.on('data', add)
    }
    const timer = setTimeout(() => {
      add('\n[stopped: it ran for the maximum time]\n')
      kill(job.id)
    }, maxRuntimeMs)
    timer.unref?.()
    const finish = (status, code) => {
      if (job.status !== 'running') return
      clearTimeout(timer)
      job.status = job.killed ? 'stopped' : status
      job.code = code
      job.ended = now()
    }
    job.child.on('error', (e) => {
      add(`\n[could not run: ${e.message}]\n`)
      finish('error', null)
    })
    job.child.on('close', (code) => finish('done', code))
    return { id: job.id }
  }

  function job(id, from = 0) {
    const j = jobs.get(String(id))
    if (!j) return null
    const f = Number.isFinite(from) && from > 0 ? from : 0
    return {
      id: j.id, command: j.command, dir: j.dir, status: j.status, code: j.code,
      text: j.out.slice(Math.max(0, f - j.base)), next: j.base + j.out.length, truncated: f < j.base,
      seconds: Math.round(((j.ended || now()) - j.started) / 1000),
    }
  }

  function stdin(id, text) {
    const j = jobs.get(String(id))
    if (!j || j.status !== 'running' || !j.child.stdin?.writable) return false
    const t = String(text ?? '').slice(0, MAX_INPUT)
    j.out += `> ${t}\n`
    j.child.stdin.write(t + (win ? '\r\n' : '\n'))
    return true
  }

  const list = () => [...jobs.values()].reverse().slice(0, 10).map((j) => ({ id: j.id, command: j.command.slice(0, 120), status: j.status, code: j.code, started: j.started }))
  const killAll = () => running().forEach((j) => kill(j.id))

  return { start, job, stdin, kill, list, killAll, running: () => running().length }
}
