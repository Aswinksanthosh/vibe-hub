/**
 * The admin helper. It runs ELEVATED (a scheduled task with highest rights, started at sign-in, installed once by
 * install.ps1) and listens on 127.0.0.1 only. It does nothing until the right PIN arms it; arming gives a random
 * session token that every later request must carry; at the end of the timer (or on "turn off") it stops every
 * command it started. The PIN hash lives in a folder only administrators can read, and the PIN is checked HERE,
 * not in the hub, so a program running as you cannot switch admin mode on without knowing the PIN.
 * State is in memory on purpose: restarting the helper (or the laptop) switches admin mode off.
 */

import { randomBytes, timingSafeEqual } from 'node:crypto'
import { existsSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { verifyPin } from './pin.mjs'

export const HOURS = [1, 2, 3, 5, 6, 12, 24, 48]
const MAX_FAILS = 5
const LOCK_MS = 15 * 60_000
const FAIL_WINDOW_MS = 15 * 60_000
const HOST_OK = /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/i
const same = (a, b) => typeof a === 'string' && typeof b === 'string' && a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b))

export function createAgent({ readPin, shell, now = Date.now, log = () => {}, setTimer = setTimeout, clearTimer = clearTimeout }) {
  let armed = null // { token, until, timer }
  let fails = []
  let lockedUntil = 0

  function disarm(why) {
    if (!armed) return
    clearTimer(armed.timer)
    armed = null
    shell.killAll()
    log(`admin mode OFF (${why})\n`)
  }
  const isArmed = () => {
    if (armed && now() >= armed.until) disarm('timer ended')
    return Boolean(armed)
  }

  function arm(pin, hours) {
    const t = now()
    if (t < lockedUntil) return { status: 429, error: `Too many wrong PINs. Try again in ${Math.ceil((lockedUntil - t) / 60_000)} minutes.` }
    const rec = readPin()
    if (!rec) return { status: 400, error: 'No admin PIN is set. Run Install.cmd on the laptop once and choose one.' }
    const h = Number(hours)
    if (!HOURS.includes(h)) return { status: 400, error: `Choose one of: ${HOURS.join(', ')} hours.` }
    if (!verifyPin(String(pin ?? ''), rec)) {
      fails = fails.filter((f) => t - f < FAIL_WINDOW_MS).concat(t)
      log('admin PIN WRONG\n')
      if (fails.length >= MAX_FAILS) {
        lockedUntil = t + LOCK_MS
        fails = []
        return { status: 429, error: 'Too many wrong PINs. Locked for 15 minutes.' }
      }
      return { status: 401, error: `Wrong PIN. ${MAX_FAILS - fails.length} tries left.` }
    }
    fails = []
    if (armed) clearTimer(armed.timer)
    const until = t + h * 3_600_000
    const timer = setTimer(() => disarm('timer ended'), h * 3_600_000)
    timer.unref?.()
    armed = { token: randomBytes(32).toString('base64url'), until, timer }
    log(`admin mode ON for ${h} h\n`)
    return { status: 200, token: armed.token, until }
  }

  const status = () => ({ pinSet: Boolean(readPin()), armed: isArmed(), until: armed ? armed.until : 0 })
  const allowed = (token) => isArmed() && same(token, armed.token)

  return { arm, disarm: (token) => (allowed(token) ? (disarm('turned off from the phone'), true) : false), status, allowed, shell, log }
}

const MAX_BODY = 8192

export function createAgentServer(agent) {
  const send = (res, status, body) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
    res.end(JSON.stringify(body))
  }
  return createServer((req, res) => {
    const ip = req.socket.remoteAddress ?? ''
    // Loopback only, a proper Host (blocks DNS tricks from web pages), and JSON only (a web page cannot send that without a permission check).
    if (!(ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1')) return send(res, 403, { error: 'Local only.' })
    if (!HOST_OK.test(req.headers.host ?? '')) return send(res, 403, { error: 'Bad host.' })
    if (req.method !== 'POST' || !/^application\/json/i.test(req.headers['content-type'] ?? '')) return send(res, 415, { error: 'JSON only.' })
    let size = 0
    const chunks = []
    req.on('data', (c) => {
      size += c.length
      if (size > MAX_BODY) req.destroy()
      else chunks.push(c)
    })
    req.on('end', () => {
      let b
      try {
        b = size ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}
      } catch {
        return send(res, 400, { error: 'Bad request.' })
      }
      const url = new URL(req.url ?? '/', 'http://x').pathname
      if (url === '/status') return send(res, 200, agent.status())
      if (url === '/arm') {
        const r = agent.arm(b.pin, b.hours)
        return send(res, r.status, r.status === 200 ? { token: r.token, until: r.until } : { error: r.error })
      }
      if (!agent.allowed(b.token)) return send(res, 403, { error: 'Admin mode is off. Turn it on with the PIN.' })
      const sh = agent.shell
      switch (url) {
        case '/disarm':
          agent.disarm(b.token)
          return send(res, 200, { ok: true })
        case '/shell/start': {
          const dir = typeof b.dir === 'string' && b.dir ? b.dir : ''
          if (dir && !(existsSync(dir) && statSync(dir).isDirectory())) return send(res, 400, { error: 'That folder does not exist.' })
          const r = sh.start(b.command, dir)
          agent.log(r.error ? `admin command refused: ${r.error}\n` : `admin RUN [${r.id}] ${String(b.command).replace(/\s+/g, ' ').slice(0, 300)}\n`)
          return send(res, r.error ? 400 : 200, r)
        }
        case '/shell/job': {
          const j = sh.job(String(b.id), Number(b.from) || 0)
          return j ? send(res, 200, j) : send(res, 404, { error: 'Unknown command.' })
        }
        case '/shell/stdin':
          return send(res, 200, { ok: sh.stdin(String(b.id), b.text) })
        case '/shell/kill':
          return send(res, 200, { ok: sh.kill(String(b.id)) })
        case '/shell/list':
          return send(res, 200, { jobs: sh.list() })
        default:
          return send(res, 404, { error: 'Not found.' })
      }
    })
  })
}
