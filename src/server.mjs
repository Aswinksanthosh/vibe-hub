/**
 * The phone page and its small API. A request must come from an allowed network (this PC, Tailscale)
 * AND carry a paired phone's key in the Authorization header.
 *
 *   GET  /, /app.js, /app.css, /health, /manifest.webmanifest?k=KEY
 *   POST /api/projects  { fetch: bool }   the list (fetch = ask GitHub what is new first)
 *   POST /api/pull      { name }          git pull --ff-only in that one project
 *   POST /api/pull-all                    the same for every project, one after another
 */

import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isAllowedAddress } from './net.mjs'
import { describe, findProjects, pull } from './projects.mjs'
import { APP_ORDER } from './services.mjs'

const WEB = join(dirname(fileURLToPath(import.meta.url)), 'web')
const FILES = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/app.css': ['app.css', 'text/css; charset=utf-8'],
  '/vibe.js': ['vibe.js', 'text/javascript; charset=utf-8'],
  '/tabs.js': ['tabs.js', 'text/javascript; charset=utf-8'],
  '/services.js': ['services.js', 'text/javascript; charset=utf-8'],
  '/icon.svg': ['icon.svg', 'image/svg+xml'],
  '/icon-192.png': ['icon-192.png', 'image/png'],
  '/icon-512.png': ['icon-512.png', 'image/png'],
  '/apple-touch-icon.png': ['apple-touch-icon.png', 'image/png'],
}
const HEADERS = {
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-store',
}
const MAX_BODY = 4096
const SAME = process.platform === 'win32' ? (s) => s.toLowerCase() : (s) => s

const send = (res, status, body, type = 'application/json; charset=utf-8') => {
  res.writeHead(status, { 'Content-Type': type, ...HEADERS })
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body))
}

function readBody(req) {
  return new Promise((resolveBody, reject) => {
    let size = 0
    const chunks = []
    req.on('data', (c) => {
      size += c.length
      if (size > MAX_BODY) {
        reject(new Error('Too much data.'))
        req.destroy()
      } else chunks.push(c)
    })
    req.on('end', () => {
      try {
        resolveBody(size ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {})
      } catch {
        reject(new Error('Bad request.'))
      }
    })
    req.on('error', reject)
  })
}

/** `selfDir`: the folder this program runs from. Pulling it restarts the program (the launcher starts it again). */
export function createHub({ config, auth, vibe = null, services = null, log = () => {}, selfDir = '', exit = (code) => process.exit(code) }) {
  const busy = new Set()
  const files = Object.fromEntries(Object.entries(FILES).map(([p, [f, type]]) => [p, { body: readFileSync(join(WEB, f)), type }]))
  const known = () => findProjects(config.root, config.hide)

  async function pullOne(name) {
    if (busy.has(name)) return { name, ok: false, changed: false, message: 'Busy: another pull is running for this project.' }
    busy.add(name)
    try {
      const r = await pull(config.root, name)
      log(`pull ${name}: ${r.ok ? (r.changed ? 'updated' : 'already up to date') : `FAILED ${r.message.replace(/\n/g, ' | ')}`}\n`)
      return r
    } finally {
      busy.delete(name)
    }
  }

  const isSelf = (name) => selfDir && SAME(resolve(config.root, name)) === SAME(resolve(selfDir))
  const restartSoon = (results) => {
    if (results.some((r) => r.changed && isSelf(r.name))) setTimeout(() => exit(75), 500).unref?.()
  }

  const server = createServer(async (req, res) => {
    try {
      if (!isAllowedAddress(req.socket.remoteAddress, config.allow)) return send(res, 403, { error: 'Not allowed from this network.' })
      const url = new URL(req.url ?? '/', 'http://x')
      const ip = req.socket.remoteAddress ?? ''
      if (req.method === 'GET') {
        if (url.pathname === '/health') return send(res, 200, 'ok', 'text/plain')
        if (url.pathname === '/manifest.webmanifest') {
          const key = url.searchParams.get('k') ?? ''
          const paired = /^[A-Za-z0-9_-]{20,64}$/.test(key) && auth.verify(ip, key).ok
          return send(res, 200, { name: 'Vibe Hub', short_name: 'Vibe Hub', display: 'standalone', background_color: '#0e1116', theme_color: '#0e1116', start_url: paired ? `/?k=${key}` : '/', icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any maskable' }, { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }] }, 'application/manifest+json')
        }
        const f = files[url.pathname]
        return f ? send(res, 200, f.body, f.type) : send(res, 404, { error: 'Not found.' })
      }
      if (req.method !== 'POST' || !url.pathname.startsWith('/api/')) return send(res, 404, { error: 'Not found.' })
      const bearer = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1]
      const who = auth.verify(ip, bearer)
      if (!who.ok) return send(res, who.status, { error: who.error })
      const body = await readBody(req)

      if (url.pathname.startsWith('/api/services/')) {
        if (!services) return send(res, 404, { error: 'Not available.' })
        const op = url.pathname.slice('/api/services/'.length)
        if (op === 'state') return send(res, 200, await services.state())
        if (op === 'restart' || op === 'restart-apps') {
          const r = await services.restartMany(op === 'restart' ? [String(body.id ?? '')] : APP_ORDER)
          if (r.error) return send(res, 409, r)
          log(`restart ${op === 'restart' ? body.id : 'apps'}: ${r.results.map((x) => `${x.id}=${x.ok ? 'ok' : 'FAILED'}`).join(' ')}\n`)
          send(res, 200, { results: r.results })
          if (r.selfRestart) services.restartSelf()
          return
        }
        return send(res, 404, { error: 'Not found.' })
      }
      if (url.pathname.startsWith('/api/vibe/')) {
        if (!vibe) return send(res, 404, { error: 'Not available.' })
        const op = url.pathname.slice('/api/vibe/'.length)
        if (op === 'state') {
          const r = vibe.running()
          return send(res, 200, { available: vibe.available(), reports: vibe.reports(), running: r ? { id: r.id, url: r.url } : null })
        }
        if (op === 'analyze') {
          const r = vibe.start(body.url, body.lang)
          if (r.error) log(`analyze refused: ${r.error}\n`)
          else log(`analyze started ${r.id}\n`)
          return send(res, r.error ? 400 : 200, r)
        }
        if (op === 'job') return vibe.job(body.id) ? send(res, 200, vibe.job(body.id)) : send(res, 404, { error: 'Unknown job.' })
        if (op === 'report') {
          const text = vibe.report(body.id)
          return text === null ? send(res, 404, { error: 'No such report.' }) : send(res, 200, { report: text })
        }
        return send(res, 404, { error: 'Not found.' })
      }
      if (url.pathname === '/api/projects') {
        const names = known()
        const list = []
        for (let i = 0; i < names.length; i += 4) list.push(...(await Promise.all(names.slice(i, i + 4).map((n) => describe(config.root, n, body.fetch === true)))))
        return send(res, 200, { root: config.root, projects: list })
      }
      if (url.pathname === '/api/pull') {
        const name = String(body.name ?? '')
        if (!known().includes(name)) return send(res, 404, { error: 'Unknown project.' })
        const r = await pullOne(name)
        const info = await describe(config.root, name, false)
        send(res, 200, { result: r, project: info })
        return restartSoon([r])
      }
      if (url.pathname === '/api/pull-all') {
        const results = []
        for (const name of known()) results.push(await pullOne(name))
        const projects = await Promise.all(known().map((n) => describe(config.root, n, false)))
        send(res, 200, { results, projects })
        return restartSoon(results)
      }
      return send(res, 404, { error: 'Not found.' })
    } catch (err) {
      log(`error: ${err.message}\n`)
      if (!res.headersSent) send(res, 400, { error: 'Bad request.' })
    }
  })
  return server
}
