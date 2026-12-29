/**
 * The phone page and its small API. A request must come from an allowed network (this PC, Tailscale)
 * AND carry a paired phone's key in the Authorization header.
 *
 *   GET  /, /app.js, /app.css, /health, /manifest.webmanifest?k=KEY
 *   POST /api/projects  { fetch: bool }   the list (fetch = ask GitHub what is new first)
 *   POST /api/pull      { name }          git pull --ff-only in that one project
 *   POST /api/pull-all                    the same for every project, one after another
 */

import { existsSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isAllowedAddress } from './net.mjs'
import { buildBoard } from './board.mjs'
import { deleteTask, readReference } from './reference.mjs'
import { createDiary } from './diary.mjs'
import { describe as describeProject, findProjects, pull } from './projects.mjs'
import { APP_ORDER } from './services.mjs'
import { cleanName, laptopName } from './config.mjs'
import { iconText, makeIcon } from './icon.mjs'
import { THEMES, resolveTheme, themeCss } from './themes.mjs'
import { homedir } from 'node:os'
import { keyFromPaste } from './links.mjs'
import { checkLaptopSetup } from './setupcheck.mjs'
import { createMind } from './mind.mjs'

const WEB = join(dirname(fileURLToPath(import.meta.url)), 'web')
const FILES = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/mind': ['mind.html', 'text/html; charset=utf-8'],
  '/mind.css': ['mind.css', 'text/css; charset=utf-8'],
  '/mind.js': ['mind.js', 'text/javascript; charset=utf-8'],
  '/mind-icon.svg': ['mind-icon.svg', 'image/svg+xml'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/app.css': ['app.css', 'text/css; charset=utf-8'],
  '/tabs.js': ['tabs.js', 'text/javascript; charset=utf-8'],
  '/services.js': ['services.js', 'text/javascript; charset=utf-8'],
  '/loading.js': ['loading.js', 'text/javascript; charset=utf-8'],
  '/console.js': ['console.js', 'text/javascript; charset=utf-8'],
  '/hints.js': ['hints.js', 'text/javascript; charset=utf-8'],
  '/away.js': ['away.js', 'text/javascript; charset=utf-8'],
  '/gaming.js': ['gaming.js', 'text/javascript; charset=utf-8'],
  '/power.js': ['power.js', 'text/javascript; charset=utf-8'],
  '/everything.js': ['everything.js', 'text/javascript; charset=utf-8'],
  '/home.js': ['home.js', 'text/javascript; charset=utf-8'],
  '/record.js': ['record.js', 'text/javascript; charset=utf-8'],
  '/controls.js': ['controls.js', 'text/javascript; charset=utf-8'],
  '/reference.js': ['reference.js', 'text/javascript; charset=utf-8'],
  '/trylist.js': ['trylist.js', 'text/javascript; charset=utf-8'],
  '/setup.js': ['setup.js', 'text/javascript; charset=utf-8'],
  '/header.js': ['header.js', 'text/javascript; charset=utf-8'],
  '/gate.js': ['gate.js', 'text/javascript; charset=utf-8'],
  '/pc-common.js': ['pc-common.js', 'text/javascript; charset=utf-8'],
  '/pc.css': ['pc.css', 'text/css; charset=utf-8'],
  '/icon.svg': ['icon.svg', 'image/svg+xml'],
  '/icon-192.png': ['icon-192.png', 'image/png'],
  '/icon-512.png': ['icon-512.png', 'image/png'],
  '/apple-touch-icon.png': ['apple-touch-icon.png', 'image/png'],
}
// The projects board (this hub's own /board/) and Vibe Edit (its own port on this laptop) may be shown inside the page; nothing else may be framed, and nobody may frame the hub.
export const cspFor = (editPort) => `default-src 'self'; img-src 'self' data: blob:; frame-src 'self' http://*:${Number(editPort) || 8802}; frame-ancestors 'none'`
const HEADERS = {
  'Content-Security-Policy': cspFor(8802),
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-store',
}
const MAX_BODY = 4096
const MAX_CLIPBOARD = 16 * 1024 // text between the phone and the PC clipboard
const HUB_LINK_LABEL = 'Vibe Hub link'
const SAME = process.platform === 'win32' ? (s) => s.toLowerCase() : (s) => s

const send = (res, status, body, type = 'application/json; charset=utf-8') => {
  res.writeHead(status, { 'Content-Type': type, ...HEADERS, ...(res.hubCsp ? { 'Content-Security-Policy': res.hubCsp } : {}) })
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body))
}

function readBody(req, limit = MAX_BODY) {
  return new Promise((resolveBody, reject) => {
    let size = 0
    const chunks = []
    req.on('data', (c) => {
      size += c.length
      if (size > limit) {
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
export function createHub({ config, auth, editAuth = null, pc = null, pairing = null, links = null, trylist = null, saveSettings = () => {}, services = null, shell = null, referenceCommit = undefined, adminCall = null, boot = null, power = null, lpc = null, gaming = null, away = null, updateAll = null, serviceOf = () => null, log = () => {}, selfDir = '', mind = null, exit = (code) => process.exit(code) }) {
  const busy = new Set()
  const vaultDir = config.vaultDir || (selfDir ? join(dirname(selfDir), 'vault-01') : '')
  const liveMind = mind || createMind({ file: join(homedir(), '.vibehub', 'mind.json'), todoFile: vaultDir ? join(vaultDir, 'todo-me.md') : '' })
  const files = Object.fromEntries(Object.entries(FILES).map(([p, [f, type]]) => [p, { body: readFileSync(join(WEB, f)), type }]))
  const known = () => findProjects(config.root, config.hide)
  // the owner's diary app (in their private vault), served from where it already is on this laptop
  const diary = createDiary({ dir: config.diaryDir || (selfDir ? join(dirname(selfDir), 'vault-01', 'diary-app') : ''), auth })
  // the PR plan page (also in the vault), same rules, own address and cookie
  const prplan = createDiary({ dir: config.prDir || (selfDir ? join(dirname(selfDir), 'vault-01', 'pr-notes') : ''), auth, base: '/prplan', cookie: 'vhp', label: 'PR Plan', what: 'PR plan', setting: 'prDir' })
  // the projects board: built fresh from the vault's projects.md and each project's context.md every time it is opened (src/board.mjs)
  const board = createDiary({
    dir: '', auth, base: '/board', cookie: 'vhb', label: 'Projects board', what: 'projects board', setting: 'vaultDir',
    page: () => buildBoard({ vaultDir: config.vaultDir || (selfDir ? join(dirname(selfDir), 'vault-01') : ''), reposDir: config.root, owner: config.boardOwner }),
  })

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

  /** A project name from the phone becomes a folder only if it is in the list the hub found itself ('' = the projects folder). */
  const projectDir = (name) => {
    if (!name) return config.root
    return known().includes(String(name)) ? resolve(config.root, String(name)) : null
  }
  const ADMIN_OPS = new Set(['status', 'arm', 'disarm', 'shell/start', 'shell/job', 'shell/stdin', 'shell/kill', 'shell/list'])
  const oneLine = (t) => String(t).replace(/\s+/g, ' ').slice(0, 200)

  const server = createServer(async (req, res) => {
    try {
      if (!isAllowedAddress(req.socket.remoteAddress, config.allow)) return send(res, 403, { error: 'Not allowed from this network.' })
      const url = new URL(req.url ?? '/', 'http://x')
      const ip = req.socket.remoteAddress ?? ''
      res.hubCsp = cspFor(config.servicePorts?.vibeedit)
      if (req.method === 'GET') {
        if (diary.handle(req, res, url, ip)) return
        if (prplan.handle(req, res, url, ip)) return
        if (board.handle(req, res, url, ip)) return
        if (url.pathname === '/health') return send(res, 200, 'ok', 'text/plain')
        const theme = () => resolveTheme(config.theme, laptopName(config))
        if (url.pathname === '/theme.css') return send(res, 200, themeCss(theme()), 'text/css; charset=utf-8')
        const iconSize = { '/icon-192.png': 192, '/icon-512.png': 512, '/apple-touch-icon.png': 180 }[url.pathname]
        if (iconSize) {
          const t = theme()
          return send(res, 200, makeIcon(iconSize, t.accent, t.bg, iconText(laptopName(config))), 'image/png')
        }
        if (url.pathname === '/manifest.webmanifest') {
          const key = url.searchParams.get('k') ?? ''
          const paired = /^[A-Za-z0-9_-]{20,64}$/.test(key) && auth.verify(ip, key).ok
          const t = theme()
          return send(res, 200, { name: `Vibe Hub · ${laptopName(config)}`, short_name: laptopName(config), display: 'standalone', background_color: t.bg, theme_color: t.bg, start_url: paired ? `/?k=${key}` : '/', icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any maskable' }, { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }] }, 'application/manifest+json')
        }
        if (url.pathname === '/mind.webmanifest') {
          const key = url.searchParams.get('k') ?? ''
          const paired = Boolean(key) && auth.verify(ip, key).ok
          return send(res, 200, { name: 'AI Mind', short_name: 'Mind', display: 'standalone', background_color: '#030712', theme_color: '#030712', start_url: paired ? `/mind?k=${key}` : '/mind', icons: [{ src: '/mind-icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' }] }, 'application/manifest+json')
        }
        if (url.pathname === '/api/mind/stream') {
          const key = url.searchParams.get('k') ?? ''
          const who = auth.verify(ip, key)
          if (!who.ok) return send(res, who.status, { error: who.error })
          return liveMind.subscribe(res)
        }
        const f = files[url.pathname]
        if (url.pathname === '/mind' && f) {
          res.hubCsp = cspFor(config.editPort).replace("frame-ancestors 'none'", "frame-ancestors 'self'")
        }
        return f ? send(res, 200, f.body, f.type) : send(res, 404, { error: 'Not found.' })
      }
      if (req.method !== 'POST' || !url.pathname.startsWith('/api/')) return send(res, 404, { error: 'Not found.' })
      const bearer = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1]
      const who = auth.verify(ip, bearer)
      if (!who.ok) return send(res, who.status, { error: who.error })
      const body = await readBody(req, url.pathname === '/api/pc/clipboard' ? MAX_CLIPBOARD : MAX_BODY)
      if (url.pathname.startsWith('/api/pc/')) {
        // The PC controls (formerly Remote PC): same page, same pairing. Its own PIN (if set) is checked inside.
        if (!pc) return send(res, 404, { error: 'The PC controls are not available here.' })
        return pc.api.handle(`/api/${url.pathname.slice('/api/pc/'.length)}`, body, who, ip, req.headers['x-unlock'], res)
      }

      if (url.pathname.startsWith('/api/devices/')) {
        // paired phones of the hub and of Vibe Edit (Vibe Edit's list is its own file on this laptop; its program notices the change by itself)
        const apps = { hub: auth, edit: editAuth }
        const APP_NAME = { hub: 'Vibe Hub', edit: 'Vibe Edit' }
        const LINK_ID = { edit: 'vibeedit' }
        const op = url.pathname.slice('/api/devices/'.length)
        const target = apps[String(body.app ?? '')]
        if (op === 'list') return send(res, 200, { thisId: who.id, apps: Object.entries(apps).map(([id, a]) => ({ id, name: APP_NAME[id], phones: a ? a.list() : [] })) })
        if (op === 'forget' || op === 'forget-all') {
          if (!target) return send(res, 400, { error: 'Unknown program.' })
          const before = LINK_ID[body.app] ? target.list() : []
          const n = op === 'forget' ? target.forget(String(body.id ?? '')) : target.forgetAll()
          // the hub's own "Open Vibe Edit" key is one of Vibe Edit's paired phones: when it is forgotten the saved link is dead too
          if (LINK_ID[body.app] && links && (op === 'forget-all' || before.some((p) => p.id === String(body.id ?? '') && p.label === HUB_LINK_LABEL))) links.clear(LINK_ID[body.app])
          log(`devices: ${op} in ${body.app} (${n})\n`)
          return send(res, 200, { forgot: n })
        }
        return send(res, 404, { error: 'Not found.' })
      }
      if (url.pathname === '/api/availability') {
        // Which buttons work on THIS laptop (a program may not be installed here, or needs Windows). The page shows the others switched off.
        const sv = services ? await services.state().catch(() => null) : null
        const by = (id) => sv?.services?.find((s) => s.id === id)
        const yes = { ok: true }
        const win = !sv || sv.supported
        const lpcOk = lpc ? Boolean((await lpc.status().catch(() => null))?.supported) : false
        const prog = (id, name) => {
          const s = by(id)
          return !sv || !win || s?.installed || s?.running ? yes : { ok: false, reason: `${name} is not installed on this laptop.` }
        }
        const items = {
          hub: yes, code: yes, settings: yes, projects: yes,
          services: win ? yes : { ok: false, reason: 'Services can only be restarted on the Windows laptop.' },
          console: config.console === false ? { ok: false, reason: 'The Console is switched off on this laptop.' } : yes,
          away: !away ? { ok: false, reason: 'Away mode is not available here.' } : win ? yes : { ok: false, reason: 'Away mode needs the Windows laptop.' },
          pc: !pc ? { ok: false, reason: 'The PC controls are switched off on this laptop.' } : pc.control || lpcOk ? yes : { ok: false, reason: 'The PC controls need Windows (or Bazzite).' },
          edit: prog('vibeedit', 'Vibe Edit'),
          record: !pc ? { ok: false, reason: 'The PC controls are switched off on this laptop.' } : win ? { ok: false, reason: 'Instant replay is for the Bazzite laptop.' } : yes,
          tv: prog('remotetv', 'Remote TV'),
        }
        return send(res, 200, { items })
      }
      if (url.pathname === '/api/phones/add') {
        // A QR code for another phone: a NEW pairing key, so only a phone that is paired already can ask for it.
        if (!pairing) return send(res, 404, { error: 'Adding a phone is not available here.' })
        try {
          const r = pairing(String(body.name ?? 'Phone'))
          log('phone added from the page\n')
          return send(res, 200, r)
        } catch (err) {
          return send(res, 400, { error: String(err?.message ?? err).slice(0, 200) })
        }
      }
      if (url.pathname === '/api/laptop/get') return send(res, 200, { name: laptopName(config), theme: config.theme, themes: THEMES.map((t) => ({ id: t.id, label: t.label, accent: t.accent })), shown: resolveTheme(config.theme, laptopName(config)).id })
      if (url.pathname === '/api/laptop/set') {
        const name = cleanName(String(body.name ?? ''))
        const theme = String(body.theme ?? 'auto')
        if (theme !== 'auto' && !THEMES.some((t) => t.id === theme)) return send(res, 400, { error: 'Unknown colour.' })
        config.name = name
        config.theme = theme
        saveSettings({ name, theme })
        log(`laptop set: ${laptopName(config)} / ${theme}\n`)
        return send(res, 200, { ok: true })
      }
      if (url.pathname === '/api/links/list') {
        const sv = services && (await services.state())
        const st = sv?.services
        const host = String(req.headers.host ?? '').replace(/:\d+$/, '').replace(/^\[|\]$/g, '')
        const items = ['remotetv', 'vibeedit'].map((id) => {
          const svc = services?.info?.(id)
          const key = links ? links.get(id) : ''
          const s = st?.find((x) => x.id === id)
          return { id, name: svc?.name ?? id, port: svc?.port ?? 0, startup: sv?.startup?.[id] ?? null, auto: id === 'vibeedit' && Boolean(editAuth), running: s ? s.running : null, installed: s ? s.installed : null, url: key && /^[\w.:-]+$/.test(host) && svc ? `http://${host.includes(':') ? `[${host}]` : host}:${svc.port}/?k=${key}` : '' }
        })
        return send(res, 200, { items })
      }
      if (url.pathname === '/api/links/auto') {
        // Vibe Edit lives on this laptop: the hub pairs itself there, so its Open button works without pasting anything
        const autoId = String(body.id ?? '')
        const autoAuth = autoId === 'vibeedit' ? editAuth : null
        if (!links || !autoAuth) return send(res, 400, { error: 'This one cannot be set up automatically. Paste its address instead.' })
        try {
          const { key } = autoAuth.add(HUB_LINK_LABEL)
          links.set(autoId, key)
        } catch (err) {
          return send(res, 400, { error: err.message })
        }
        log(`link set up automatically for ${autoId}\n`)
        return send(res, 200, { ok: true })
      }
      if (url.pathname === '/api/links/set' || url.pathname === '/api/links/clear') {
        const id = String(body.id ?? '')
        const svc = services?.info?.(id)
        if (!links || !svc || id === 'hub') return send(res, 400, { error: 'Unknown program.' })
        if (url.pathname === '/api/links/clear') {
          links.clear(id)
          return send(res, 200, { ok: true })
        }
        const key = keyFromPaste(body.url, svc.port)
        if (!key) return send(res, 400, { error: `That is not ${svc.name}'s address. Paste the whole address from its browser tab (it ends with ?k=... and uses port ${svc.port}).` })
        links.set(id, key)
        log(`link saved for ${id}\n`)
        return send(res, 200, { ok: true })
      }
      if (url.pathname.startsWith('/api/everything/')) {
        if (!updateAll) return send(res, 404, { error: 'Not available.' })
        const op = url.pathname.slice('/api/everything/'.length)
        if (op === 'start') {
          const only = body.only === undefined ? '' : String(body.only)
          const skip = Array.isArray(body.skip) ? body.skip.map(String).slice(0, 100) : []
          const r = updateAll.start({ only, pull: body.pull !== false, skip })
          log(r.error ? `restart refused: ${r.error}\n` : `restart started${only ? ` for ${only}` : ' for everything'}${body.pull === false ? ' (no pull)' : ''}\n`)
          return send(res, r.error ? 409 : 200, r)
        }
        if (op === 'status') return send(res, 200, { state: updateAll.status() })
        return send(res, 404, { error: 'Not found.' })
      }
      if (url.pathname.startsWith('/api/away/')) {
        if (!away) return send(res, 404, { error: 'Not available.' })
        const op = url.pathname.slice('/api/away/'.length)
        if (op === 'state') return send(res, 200, await away.status())
        if (op === 'start') {
          const r = await away.start(body.hours, body.screen, body.gpuOff === true)
          return send(res, r.error ? 400 : 200, r)
        }
        if (op === 'gpu') {
          const r = await away.setGpu(body.on === true)
          return send(res, r.error ? 400 : 200, r)
        }
        if (op === 'stop') {
          const r = await away.stop()
          return send(res, r.error ? 400 : 200, r)
        }
        return send(res, 404, { error: 'Not found.' })
      }
      if (url.pathname.startsWith('/api/power/')) {
        // Bazzite: power mode, sleep timer and battery charge limit. The phone sends only a choice from a fixed list (src/power.mjs); never a command or a path.
        if (!power) return send(res, 404, { error: 'Not available.' })
        const op = url.pathname.slice('/api/power/'.length)
        if (op === 'state') return send(res, 200, await power.status())
        const arg = { mode: body.mode, sleep: body.minutes, limit: body.percent }
        if (Object.hasOwn(arg, op)) {
          const r = await power[op](arg[op])
          return send(res, r.error ? 400 : 200, r)
        }
        return send(res, 404, { error: 'Not found.' })
      }
      if (url.pathname.startsWith('/api/lpc/')) {
        // Bazzite: basic PC controls (power buttons, volume, media keys, a few apps). The phone sends only a word from a fixed list (src/linuxpc.mjs); never a command or a path.
        if (!lpc) return send(res, 404, { error: 'Not available.' })
        const op = url.pathname.slice('/api/lpc/'.length)
        if (op === 'state') return send(res, 200, await lpc.status())
        const arg = { power: body.action, volume: body.action, media: body.action, app: body.id }
        if (Object.hasOwn(arg, op)) {
          const r = await lpc[op](arg[op])
          return send(res, r.error ? 400 : 200, r)
        }
        return send(res, 404, { error: 'Not found.' })
      }
      if (url.pathname === '/api/trylist' || url.pathname === '/api/trylist/mark') {
        // Reference > Try: a fixed list of repos to try (src/trylist.mjs). The phone can only read it and set a mark from a fixed list on an id from it.
        if (!trylist) return send(res, 404, { error: 'Not available.' })
        if (url.pathname === '/api/trylist') return send(res, 200, trylist.state())
        const r = trylist.mark(body.id, body.mark)
        return send(res, r.error ? 400 : 200, r)
      }
      if (url.pathname === '/api/reference' || url.pathname === '/api/reference/delete-task') {
        // the Reference tab: links, five tasks and repos from the vault's Markdown files (src/reference.mjs). Read only, except removing one task.
        const vault = config.vaultDir || (selfDir ? join(dirname(selfDir), 'vault-01') : '')
        if (url.pathname === '/api/reference') return send(res, 200, readReference(vault))
        const r = await deleteTask(vault, body.text, referenceCommit)
        return send(res, r.error ? 400 : 200, r)
      }
      if (url.pathname.startsWith('/api/gaming/')) {
        // Bazzite: stop or start Gaming Mode (the sddm login screen). The phone sends no text; the hub runs one of two fixed commands (src/gamemode.mjs).
        if (!gaming) return send(res, 404, { error: 'Not available.' })
        const op = url.pathname.slice('/api/gaming/'.length)
        if (op === 'state') return send(res, 200, await gaming.status())
        if (op === 'auto') return send(res, 200, await gaming.setAuto(body.on === true))
        if (op === 'stop' || op === 'start' || op === 'laptop' || op === 'tv') {
          const r = await gaming[op]()
          return send(res, r.error ? 400 : 200, r)
        }
        return send(res, 404, { error: 'Not found.' })
      }
      if (url.pathname.startsWith('/api/boot/')) {
        // The Boot menu switch (rEFInd). The phone only says "on" or "off"; the hub starts one of three fixed locked tasks (src/bootmenu.mjs).
        if (!boot) return send(res, 404, { error: 'Not available.' })
        const op = url.pathname.slice('/api/boot/'.length)
        if (op === 'state') return send(res, 200, await boot.status())
        if (op === 'set') {
          const r = await boot.set(body.on)
          return send(res, r.error ? 400 : 200, r)
        }
        if (op === 'default') {
          const r = await boot.setDefault(body.os === undefined ? 'windows' : body.os)
          return send(res, r.error ? 400 : 200, r)
        }
        return send(res, 404, { error: 'Not found.' })
      }
      if (url.pathname.startsWith('/api/shell/')) {
        if (!shell || !config.console) return send(res, 404, { error: 'The console is switched off.' })
        const op = url.pathname.slice('/api/shell/'.length)
        if (op === 'start') {
          const dir = projectDir(body.project)
          if (dir === null) return send(res, 404, { error: 'Unknown project.' })
          const r = shell.start(body.command, dir)
          log(r.error ? `console refused: ${r.error}\n` : `console RUN [${r.id}] ${oneLine(body.command)}\n`)
          return send(res, r.error ? 400 : 200, r)
        }
        if (op === 'job') {
          const j = shell.job(String(body.id ?? ''), Number(body.from) || 0)
          return j ? send(res, 200, j) : send(res, 404, { error: 'Unknown command.' })
        }
        if (op === 'stdin') return send(res, 200, { ok: shell.stdin(String(body.id ?? ''), body.text) })
        if (op === 'kill') return send(res, 200, { ok: shell.kill(String(body.id ?? '')) })
        if (op === 'list') return send(res, 200, { jobs: shell.list() })
        return send(res, 404, { error: 'Not found.' })
      }
      if (url.pathname.startsWith('/api/admin/')) {
        const op = url.pathname.slice('/api/admin/'.length)
        if (!adminCall || !config.console || !ADMIN_OPS.has(op)) return send(res, 404, { error: 'Not available.' })
        const payload = { ...body }
        if (op === 'shell/start') {
          const dir = projectDir(body.project)
          if (dir === null) return send(res, 404, { error: 'Unknown project.' })
          payload.dir = dir
          delete payload.project
        }
        const r = await adminCall(op, payload)
        if (op === 'arm') log(`admin arm via phone: ${r.status === 200 ? 'ok' : `refused (${r.status})`}\n`)
        return send(res, r.status, r.data)
      }
      if (url.pathname.startsWith('/api/services/')) {
        if (!services) return send(res, 404, { error: 'Not available.' })
        const op = url.pathname.slice('/api/services/'.length)
        if (op === 'state') return send(res, 200, await services.state())
        if (op === 'startup') {
          const r = await services.setStartup(String(body.id ?? ''), body.on === true)
          log(`startup ${body.id} -> ${body.on === true}: ${r.ok ? 'ok' : r.message}\n`)
          return send(res, r.ok ? 200 : 400, r)
        }
        if (op === 'restart' || op === 'restart-apps' || op === 'restart-selected') {
          // 'restart-selected': only the programs the owner ticked (ids from the fixed list, in the fixed order, the hub last)
          const picked = op === 'restart-selected' && Array.isArray(body.ids) ? APP_ORDER.filter((id) => body.ids.includes(id)) : []
          if (op === 'restart-selected' && !picked.length) return send(res, 400, { error: 'Tick at least one app first.' })
          const r = await services.restartMany(op === 'restart' ? [String(body.id ?? '')] : op === 'restart-selected' ? picked : APP_ORDER)
          if (r.error) return send(res, 409, r)
          log(`restart ${op === 'restart' ? body.id : op === 'restart-selected' ? 'selected' : 'apps'}: ${r.results.map((x) => `${x.id}=${x.ok ? 'ok' : 'FAILED'}`).join(' ')}\n`)
          send(res, 200, { results: r.results })
          if (r.selfRestart) services.restartSelf()
          return
        }
        return send(res, 404, { error: 'Not found.' })
      }
      if (url.pathname === '/api/projects') {
        const names = known()
        const list = []
        for (let i = 0; i < names.length; i += 4) list.push(...(await Promise.all(names.slice(i, i + 4).map(async (n) => ({ ...(await describeProject(config.root, n, body.fetch === true)), service: serviceOf(n) })))))
        list.sort((a, b) => (b.ct ?? 0) - (a.ct ?? 0) || a.name.localeCompare(b.name)) // the project edited most recently first
        return send(res, 200, { root: config.root, projects: list })
      }
      if (url.pathname === '/api/pull') {
        const name = String(body.name ?? '')
        if (!known().includes(name)) return send(res, 404, { error: 'Unknown project.' })
        const r = await pullOne(name)
        const info = { ...(await describeProject(config.root, name, false)), service: serviceOf(name) }
        send(res, 200, { result: r, project: info })
        return restartSoon([r])
      }
      if (url.pathname === '/api/pull-all') {
        const results = []
        for (const name of known()) results.push(await pullOne(name))
        const projects = await Promise.all(known().map(async (n) => ({ ...(await describeProject(config.root, n, false)), service: serviceOf(n) })))
        projects.sort((a, b) => (b.ct ?? 0) - (a.ct ?? 0) || a.name.localeCompare(b.name))
        send(res, 200, { results, projects })
        return restartSoon(results)
      }
      if (url.pathname === '/api/setup/check') {
        return send(res, 200, await checkLaptopSetup({ root: config.root }))
      }
      if (url.pathname === '/api/mind/state') {
        return send(res, 200, Object.keys(body).length ? liveMind.setState(body) : liveMind.snapshot())
      }
      if (url.pathname === '/api/mind/task') {
        return send(res, 200, liveMind.mutateTask(String(body.op ?? ''), body))
      }
      if (url.pathname === '/api/mind/demo') {
        return send(res, 200, liveMind.toggleDemo(typeof body.on === 'boolean' ? body.on : undefined))
      }
      return send(res, 404, { error: 'Not found.' })
    } catch (err) {
      log(`error: ${err.message}\n`)
      if (!res.headersSent) send(res, 400, { error: 'Bad request.' })
    }
  })
  return server
}
