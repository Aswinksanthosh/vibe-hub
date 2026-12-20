/**
 * The phone page and its API. One small server, no outside connections.
 *
 *   GET  /                      the page (and its script, style and icons)
 *   GET  /health                {ok:true}, so the installer can tell the program is up
 *   GET  /manifest.webmanifest  makes "Add to Home Screen" keep the pairing key (see page)
 *   POST /api/state             everything the page shows              (needs a paired phone)
 *   POST /api/do                {action, arg, pc}: one button          (needs a paired phone)
 *   POST /api/clipboard         {text} copies to this PC; {} reads it   (needs a paired phone)
 *   POST /api/avatar | /api/gameart   small pictures                   (needs a paired phone)
 *
 * Who can connect: only the networks in config.allow (this PC, Tailscale, optionally your home
 * network). A request must carry a paired phone's key in the Authorization header, never in a cookie,
 * so other websites cannot make a browser send it.
 */

import { createServer } from 'node:http'
import { createHash, randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { hostname as osHostname } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { ACTIONS } from './actions.mjs'
import { classifyAddress, isAllowedAddress } from './net.mjs'

const MAX_BODY = 2048
const MAX_CLIPBOARD_BODY = 16 * 1024 // the clipboard route only: up to 2000 characters, escaped

// The home-screen icon takes the colour of this PC's theme (pink neon, amber tactical, blue clean), picked the same way the page picks it:
// the PC's own theme setting, then its accent, then what its name suggests (ROG: neon, TUF: tactical).
const ICON_COLOURS = { neon: ['#ff5fae', '#4a1440'], tactical: ['#ffa927', '#3a2a08'], clean: ['#4fb3ff', '#16324a'] }
const ACCENT_THEME = { pink: 'neon', purple: 'neon', amber: 'tactical', red: 'tactical' }
export function iconTheme(config, host = osHostname()) {
  if (ICON_COLOURS[config?.theme]) return config.theme
  if (ACCENT_THEME[config?.accent]) return ACCENT_THEME[config.accent]
  const text = config?.name || host || ''
  return /ROG/i.test(text) ? 'neon' : /TUF/i.test(text) ? 'tactical' : 'clean'
}
/** The shortcut on the home screen is named after this PC: its own name from Settings, else the computer name. Plain text, short. */
export const shortcutName = (config, host = osHostname()) => String(config?.name || host || 'Remote PC').replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 30) || 'Remote PC'
// The "Buy me a coffee" button in the footer: only a payment page on a known host is ever shown.
export const safeCoffeeUrl = (u) => (/^https:\/\/(buy\.stripe\.com|ko-fi\.com|www\.buymeacoffee\.com)\/[A-Za-z0-9_\-/]{1,80}$/.test(String(u ?? '')) ? String(u) : '')
export const iconSvg = (theme) => {
  const [a, a2] = ICON_COLOURS[theme] ?? ICON_COLOURS.clean
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a2}"/><stop offset="1" stop-color="#0b1016"/></linearGradient></defs><rect width="512" height="512" rx="112" fill="url(#g)"/><g fill="none" stroke="${a}" stroke-width="30" stroke-linecap="round"><path d="M256 124v110"/><path d="M170 178a124 124 0 1 0 172 0"/></g></svg>`
}
const ICON_FILES = { '/icon-192.png': 'icon-192', '/icon-512.png': 'icon-512', '/apple-touch-icon.png': 'apple-touch-icon' }

const gzCache = new Map()
/**
 * Sends a file or page. The browser gets an ETag, so a page that did not change costs a tiny "304 unchanged" instead of the whole file,
 * and text is sent compressed when the browser accepts it (Tailscale paths can be slow).
 */
function sendBody(req, res, headers, body, compress) {
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(String(body))
  const etag = `"${createHash('sha1').update(buf).digest('base64url').slice(0, 22)}"`
  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304, { etag, 'cache-control': headers['cache-control'] ?? 'no-cache' })
    return res.end()
  }
  const out = { ...headers, etag, vary: 'Accept-Encoding' }
  if (compress && buf.length > 600 && /\bgzip\b/.test(String(req.headers['accept-encoding'] ?? ''))) {
    let gz = gzCache.get(etag)
    if (!gz) {
      gz = gzipSync(buf)
      gzCache.set(etag, gz)
      if (gzCache.size > 60) gzCache.delete(gzCache.keys().next().value)
    }
    res.writeHead(200, { ...out, 'content-encoding': 'gzip', 'content-length': gz.length })
    return res.end(gz)
  }
  res.writeHead(200, { ...out, 'content-length': buf.length })
  return res.end(buf)
}

const STATIC = {
  '/': ['index.html', 'text/html; charset=utf-8', 'no-cache'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8', 'no-cache'],
  '/player.js': ['player.js', 'text/javascript; charset=utf-8', 'no-cache'],
  '/managers.js': ['managers.js', 'text/javascript; charset=utf-8', 'no-cache'],
  '/cards.js': ['cards.js', 'text/javascript; charset=utf-8', 'no-cache'],
  '/app.css': ['app.css', 'text/css; charset=utf-8', 'no-cache'],
  '/settings': ['settings.html', 'text/html; charset=utf-8', 'no-cache'],
  '/settings.js': ['settings.js', 'text/javascript; charset=utf-8', 'no-cache'],
  '/common.js': ['common.js', 'text/javascript; charset=utf-8', 'no-cache'],
}

// The Settings page can also be opened ON the PC itself, with no phone key (but with the PIN, if one is set). Only for loopback, only for the
// settings calls, and only when the request really comes from that page: a custom header (a website cannot add one without being asked
// first) and a local Host / Origin (so a web page cannot reach it through a trick with names).
const LOCAL_HOST = /^(127\.0\.0\.1|localhost|\[::1\]):\d+$/
const LOCAL_ORIGIN = /^http:\/\/(127\.0\.0\.1|localhost|\[::1\]):\d+$/
const localOnly = (p) => p === '/api/unlock' || p.startsWith('/api/settings') || p.startsWith('/api/local/')
const isLocalPage = (req, ip) =>
  classifyAddress(ip) === 'loopback' &&
  req.headers['x-rsp-local'] === '1' &&
  LOCAL_HOST.test(String(req.headers.host ?? '')) &&
  (req.headers.origin === undefined || LOCAL_ORIGIN.test(String(req.headers.origin)))

const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob:; connect-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"

function readBody(req, limit = MAX_BODY) {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks = []
    req.on('data', (c) => {
      size += c.length
      if (size > limit) {
        reject(Object.assign(new Error('Too large.'), { status: 413 }))
        req.destroy()
        return
      }
      chunks.push(c)
    })
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'))
      } catch {
        reject(Object.assign(new Error('Bad request.'), { status: 400 }))
      }
    })
    req.on('error', reject)
  })
}

const json = (res, status, obj, headers = {}) => {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers })
  res.end(JSON.stringify(obj))
}

const sendPicture = (res, pic, maxAge) => {
  if (!pic) {
    res.writeHead(204, { 'cache-control': 'no-store' })
    return res.end()
  }
  res.writeHead(200, { 'content-type': pic.type, 'content-length': pic.bytes.length, 'cache-control': `private, max-age=${maxAge}`, 'x-content-type-options': 'nosniff' })
  return res.end(pic.bytes)
}

/**
 * The PC's phone API (state, buttons, clipboard, settings, PIN ...), without any web server of its own. `handle` answers one POST
 * (path like '/api/state') for a phone that is ALREADY authenticated (`who`), and writes the answer to `res`. The separate Remote PC
 * server below uses it, and so does Vibe Hub (which mounts it under /api/pc/ with its own pairing).
 */
export function createPcApi({ auth, pin = null, settings = null, pairing = null, diagnostics = null, actions = null, config = {}, others = () => ({}), wake = async () => {
  throw new Error('Waking is not available here.')
}, probe = async () => false, version = '', issuesUrl = '', coffeeUrl = '' }) {
  const probes = new Map()
  const probeCached = async (key, d) => {
    const hit = probes.get(key)
    if (hit && Date.now() - hit.at < 20_000) return hit.value
    const value = await probe(d)
    probes.set(key, { at: Date.now(), value })
    return value
  }
  const knownActions = new Set(actions?.names ?? ACTIONS)

  // A typed PIN gives this phone a session token for config.pinHours; it also stops working when the PIN changes.
  const unlocks = new Map() // token -> { id, version, expires }
  const unlocked = (token, id) => {
    const u = unlocks.get(String(token ?? ''))
    if (!u) return false
    if (u.expires <= Date.now() || u.version !== pin.version()) {
      unlocks.delete(token)
      return false
    }
    // A token belongs to one phone. Another phone trying it is refused, and does not end the owner's session.
    return u.id === id
  }


  async function handle(path, body, who, ip, xUnlock, res) {
    if (path === '/api/unlock') {
      if (!pin?.isSet()) return json(res, 200, { token: '' })
      const r = pin.verify(ip, body.pin)
      if (!r.ok) return json(res, r.status, { error: r.error })
      const t = Date.now()
      for (const [k, u] of unlocks) if (u.expires <= t) unlocks.delete(k)
      while (unlocks.size >= 50) unlocks.delete(unlocks.keys().next().value)
      const token = randomBytes(24).toString('base64url')
      unlocks.set(token, { id: who.id, version: pin.version(), expires: t + (Number(config.pinHours) || 12) * 3600 * 1000 })
      return json(res, 200, { token })
    }
    if (pin?.isSet() && !unlocked(xUnlock, who.id)) return json(res, 401, { error: 'Enter your PIN.', code: 'pin' })

    if (path === '/api/header') {
      // Name, battery and power mode for the top bar (nothing private: no PowerShell is started here except the battery check, cached for 30 s).
      if (!actions?.header) return json(res, 404, { error: 'Not available here.' })
      try {
        return json(res, 200, await actions.header())
      } catch (err) {
        return json(res, 502, { error: String(err?.message ?? err).slice(0, 200) })
      }
    }
    if (path === '/api/windows') {
      // The windows open on this PC (titles can be private, so only a paired phone, and its PIN if one is set, may see them).
      if (!actions?.windows) return json(res, 404, { error: 'Windows are not available here.' })
      try {
        return json(res, 200, { windows: await actions.windows() })
      } catch (err) {
        return json(res, 502, { error: String(err?.message ?? err).slice(0, 200) })
      }
    }

    if (path === '/api/diagnostics') {
      // The Fix-It report, for the phone: a paired phone (and its PIN, if one is set) can read how this PC is doing.
      if (!diagnostics) return json(res, 404, { error: 'Diagnostics are not available here.' })
      try {
        return json(res, 200, await diagnostics())
      } catch (err) {
        return json(res, 500, { error: String(err?.message ?? err).slice(0, 200) })
      }
    }

    if (path === '/api/state') {
      // If reading the PC's details fails, the page still opens with the buttons (and the problem is in the log).
      const t0 = Date.now()
      const info = actions
        ? await actions.info().catch((err) => {
            console.error('[remote] could not read the PC details:', err)
            return { name: '' }
          })
        : { name: '' }
      const took = Date.now() - t0
      if (took > 2500) console.log(`[remote] slow page data: ${(took / 1000).toFixed(1)} s (Diagnostics shows which part is slow)`)
      const list = others()
      const pcs = await Promise.all(
        Object.entries(list).map(async ([key, d]) => ({
          key,
          name: d.label,
          canWake: Boolean(d.mac),
          page: d.page,
          theme: d.theme,
          order: d.order,
          // Only PCs that can be started show "on / not answering"; asking a PC that is off costs up to 1.5 s, so the answer is kept 20 s.
          online: d.page && d.mac ? await probeCached(key, d) : null,
        })),
      )
      return json(res, 200, {
        pc: actions ? { ...info, name: config.name || info.name || 'This PC', accent: config.accent ?? '', theme: config.theme ?? '', order: config.order ?? 0, control: true } : { name: config.name || 'Helper', accent: config.accent ?? '', theme: config.theme ?? '', order: config.order ?? 0, control: false },
        others: pcs,
        phones: auth.list().map((p) => ({ id: p.id, label: p.label, current: p.id === who.id, lastSeen: p.lastSeen, connected: p.connected })),
        version,
        feedback: issuesUrl,
        coffee: safeCoffeeUrl(coffeeUrl),
      })
    }

    if (path === '/api/local/pair') {
      // Owner decision (2026-11-19): the PC's own page AND an already paired phone may add a new phone. The link is the key to the PC.
      if (!pairing) return json(res, 404, { error: 'Adding a phone is not available here.' })
      try {
        return json(res, 200, await pairing())
      } catch (err) {
        return json(res, 400, { error: String(err?.message ?? err).slice(0, 200) })
      }
    }

    if (path.startsWith('/api/settings')) {
      if (!settings) return json(res, 404, { error: 'No settings here.' })
      try {
        if (path === '/api/settings') return json(res, 200, { ...(await settings.get()), feedback: issuesUrl, coffee: safeCoffeeUrl(coffeeUrl) })
        if (path === '/api/settings/save') {
          const r = settings.save(body.changes)
          return json(res, 200, { ...r, message: r.restart ? 'Saved. This one applies after the program restarts (use Restart in Settings, About).' : 'Saved.' })
        }
        if (path === '/api/settings/restart') {
          if (!actions) return json(res, 400, { error: 'Nothing to restart here.' })
          return json(res, 200, { message: await actions.run('restart_remote') })
        }
        if (path === '/api/settings/tool') {
          // Opens a window on the PC itself, so only the PC's own Settings page may ask (never a phone).
          if (!who.local) return json(res, 403, { error: 'Open Settings on the PC itself to use this.' })
          return json(res, 200, { message: await settings.openTool(String(body.tool ?? '')) })
        }
        // Owner decision (2026-11-18): a paired phone may add and remove apps, picking from the laptop's own Start menu list.
        if (path === '/api/settings/startapps') return json(res, 200, { names: await settings.startApps() })
        if (path === '/api/settings/apps') return json(res, 200, settings.apps(body))
        if (path === '/api/settings/task') return json(res, 200, { state: await settings.setTask(body.on === true) })
        if (path === '/api/settings/pin') {
          const r = settings.changePin(ip, String(body.current ?? ''), String(body.next ?? ''))
          // A new PIN ends every PIN session, including this phone's: it has to type the new one.
          return json(res, 200, { result: r, message: r === 'removed' ? 'The PIN was removed.' : 'The PIN was changed. Type it again on the phone pages.' })
        }
      } catch (err) {
        return json(res, err?.status ?? 400, { error: String(err?.message ?? err).slice(0, 200) })
      }
      return json(res, 404, { error: 'Not found.' })
    }

    if (path === '/api/clipboard') {
      // Text between the phone and this PC's clipboard. It may hold private things, so it is never logged or kept.
      if (!actions?.clipboardGet) return json(res, 404, { error: 'The clipboard is not available here.' })
      try {
        if (typeof body.text === 'string') return json(res, 200, { message: await actions.clipboardSet(body.text) })
        return json(res, 200, { text: await actions.clipboardGet() })
      } catch (err) {
        return json(res, 502, { error: String(err?.message ?? err).slice(0, 200) })
      }
    }
    if (path === '/api/media') return json(res, 200, { media: actions?.media ? await actions.media().catch(() => null) : null })
    if (path === '/api/cover') return sendPicture(res, actions?.cover ? await actions.cover().catch(() => null) : null, 30)
    if (path === '/api/avatar') return sendPicture(res, actions ? await actions.avatar() : null, 60)
    if (path === '/api/gameart') return sendPicture(res, actions ? await actions.gameArt(String(body.game ?? '').slice(0, 100)) : null, 300)

    if (path === '/api/do') {
      const action = String(body.action ?? '')
      const arg = typeof body.arg === 'string' ? body.arg.slice(0, 100) : undefined
      try {
        if (action === 'wake') {
          const pc = others()[String(body.pc ?? '').toLowerCase()]
          if (!pc?.mac) return json(res, 400, { error: 'That PC has no wake-up address.' })
          await wake(pc)
          return json(res, 200, { message: `Wake-up signal sent to ${pc.label}. Give it up to a minute.` })
        }
        if (action === 'forget_phone') {
          const n = auth.forget(String(arg ?? ''))
          return json(res, 200, { message: n ? 'That phone was forgotten.' : 'That phone was not found.' })
        }
        if (!actions) return json(res, 400, { error: 'This device only starts other PCs.' })
        if (!knownActions.has(action)) return json(res, 400, { error: 'Unknown action.' })
        return json(res, 200, { message: (await actions.run(action, arg)) ?? 'Done.' })
      } catch (err) {
        return json(res, 502, { error: String(err?.message ?? err).slice(0, 200) })
      }
    }


    return json(res, 404, { error: 'Not found.' })
  }
  return { handle }
}

/**
 * `actions` is { run, info, avatar, gameArt } (the real PC) or null (a helper that only starts other PCs).
 * `others()` lists the PCs from pcs.json, `wake(pc)` sends the magic packet and `probe(pc)` says if a PC answers.
 */
export async function startServer({
  port = 8791,
  host = '0.0.0.0',
  allow = ['loopback', 'tailscale'],
  auth,
  pin = null,
  settings = null,
  pairing = null,
  diagnostics = null,
  actions = null,
  config = {},
  others = () => ({}),
  wake = async () => {
    throw new Error('Waking is not available here.')
  },
  probe = async () => false,
  webDir,
  version = '',
  issuesUrl = '',
  coffeeUrl = '',
}) {
  const files = new Map()
  for (const [path, [file, type, cache]] of Object.entries(STATIC)) {
    try {
      files.set(path, { body: readFileSync(join(webDir, file)), type, cache })
    } catch {
      // A missing icon only means a plainer home-screen shortcut; the page itself is checked below.
      if (path === '/' || path === '/app.js' || path === '/app.css') throw new Error(`The page file ${file} is missing from ${webDir}.`)
    }
  }
  const icons = new Map()
  for (const theme of Object.keys(ICON_COLOURS)) {
    for (const name of Object.values(ICON_FILES)) {
      try {
        icons.set(`${name}-${theme}`, readFileSync(join(webDir, 'icons', `${name}-${theme}.png`)))
      } catch {
        // A missing icon only means a plainer home-screen shortcut.
      }
    }
  }
  const api = createPcApi({ auth, pin, settings, pairing, diagnostics, actions, config, others, wake, probe, version, issuesUrl, coffeeUrl })

  const server = createServer(async (req, res) => {
    const ip = req.socket.remoteAddress
    if (!isAllowedAddress(ip, allow)) return json(res, 403, { error: 'This network is not allowed.' })
    try {
      const url = new URL(req.url ?? '/', 'http://pc')
      let path = url.pathname

      if (req.method === 'GET') {
        if (path === '/health') return json(res, 200, { ok: true, app: 'remortstartpc', version })
        if (path === '/manifest.webmanifest') {
          const key = url.searchParams.get('k') ?? ''
          const paired = /^[A-Za-z0-9_-]{20,64}$/.test(key) && auth.verify(ip, key).ok
          return json(
            res,
            200,
            {
              name: shortcutName(config),
              short_name: shortcutName(config),
              start_url: paired ? `/?k=${key}` : '/',
              scope: '/',
              display: 'standalone',
              background_color: '#0b1016',
              theme_color: '#0b1016',
              icons: [
                { src: `/icon-192-${iconTheme(config)}.png`, sizes: '192x192', type: 'image/png' },
                { src: `/icon-512-${iconTheme(config)}.png`, sizes: '512x512', type: 'image/png' },
              ],
            },
            { 'content-type': 'application/manifest+json' },
          )
        }
        const themed = /^\/(icon-192|icon-512|apple-touch-icon|icon)-(neon|tactical|clean)\.(png|svg)$/.exec(path)
        if (path === '/icon.svg' || ICON_FILES[path] || themed) {
          // The theme is also part of the address (/icon-neon.svg): a phone then never reuses an old picture of another colour.
          const theme = themed ? themed[2] : iconTheme(config)
          if (themed) path = themed[1] === 'icon' ? '/icon.svg' : `/${themed[1]}.png`
          const headers = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'cache-control': 'no-cache' }
          if (path === '/icon.svg') {
            res.writeHead(200, { ...headers, 'content-type': 'image/svg+xml' })
            return res.end(iconSvg(theme))
          }
          const png = icons.get(`${ICON_FILES[path]}-${theme}`) ?? icons.get(`${ICON_FILES[path]}-clean`)
          if (!png) return json(res, 404, { error: 'Not found.' })
          res.writeHead(200, { ...headers, 'content-type': 'image/png' })
          return res.end(png)
        }
        const f = files.get(path)
        if (!f) return json(res, 404, { error: 'Not found.' })
        const headers = { 'content-type': f.type, 'cache-control': f.cache, 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' }
        if (path === '/' || path === '/settings') Object.assign(headers, { 'content-security-policy': CSP, 'x-frame-options': 'DENY' })
        // The pages name the icon of this PC's theme in their address (see above).
        const body = path === '/' || path === '/settings' ? f.body.toString('utf8').replaceAll('{{ICON}}', iconTheme(config)).replaceAll('{{NAME}}', shortcutName(config)) : f.body
        return sendBody(req, res, headers, body, /^(text\/|application\/javascript)/.test(f.type))
      }

      if (req.method !== 'POST' || !path.startsWith('/api/')) return json(res, 404, { error: 'Not found.' })

      const bearer = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1]
      const who = !bearer && localOnly(path) && isLocalPage(req, ip) ? { ok: true, id: 'local', local: true } : auth.verify(ip, bearer)
      if (!who.ok) return json(res, who.status, { error: who.error })
      const body = await readBody(req, path === '/api/clipboard' ? MAX_CLIPBOARD_BODY : MAX_BODY)

      return api.handle(path, body, who, ip, req.headers['x-unlock'], res)
    } catch (err) {
      return json(res, err?.status ?? 500, { error: err?.status ? err.message : 'Something went wrong.' })
    }
  })

  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, host, resolve)
  })
  return { server, port: server.address().port, close: () => new Promise((r) => server.close(r)) }
}
