/**
 * The diary app of the owner's private vault, served from the laptop over Tailscale at /diary/ (read only, GET only).
 * The files stay where they are: nothing is copied into this repo or sent anywhere. Access needs the hub's pairing key: it arrives once
 * as ?k=KEY, is kept in an HttpOnly cookie for /diary only, and the address is cleaned. A path can never leave the folder (no "..",
 * no hidden files, links are resolved and checked), and nothing is cached by the browser.
 */
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.gif': 'image/gif', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff', '.txt': 'text/plain; charset=utf-8', '.mp3': 'audio/mpeg', '.mp4': 'video/mp4',
}
const HEAD = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' }
const KEY = /^[A-Za-z0-9_-]{20,64}$/

/** The file inside `dir` for a request path (after "/diary/"), or null. */
export function fileFor(dir, rel) {
  let p
  try {
    p = decodeURIComponent(rel)
  } catch {
    return null
  }
  if (!p || p.endsWith('/')) p += 'index.html'
  const parts = p.split('/')
  if (parts.some((s) => s === '' || s === '..' || s.startsWith('.') || s.includes('\0') || s.includes('\\'))) return null
  try {
    const root = realpathSync(resolve(dir))
    const file = realpathSync(join(root, ...parts))
    if (file !== root && !file.startsWith(root + sep)) return null // a link that points outside the folder
    return statSync(file).isFile() ? file : null
  } catch {
    return null
  }
}

/**
 * One private page served from a folder of the vault: `base` is the address ('/diary', '/prplan'), `cookie` its cookie name.
 * With `page` (a function that returns { html } or { error }) the page is built fresh on every request instead of read from a folder
 * (the projects board); the same key, cookie and no-store rules apply and only the page itself is served.
 */
export function createDiary({ dir, auth, base = '/diary', cookie = 'vhd', label = 'Diary App', what = 'diary', setting = 'diaryDir', page = null }) {
  const cookieKey = (req) => new RegExp(`(?:^|;\\s*)${cookie}=([A-Za-z0-9_-]+)`).exec(req.headers.cookie ?? '')?.[1] ?? ''
  const text = (res, status, body) => {
    res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', ...HEAD })
    res.end(body)
  }
  /** Handles GET <base> and <base>/...; returns true when it answered. */
  function handle(req, res, url, ip) {
    const pathname = url.pathname
    if (pathname !== base && !pathname.startsWith(base + '/')) return false
    if (pathname === base) {
      res.writeHead(302, { Location: base + '/' + url.search, ...HEAD }) // relative links need the trailing slash; the key (if any) goes along
      res.end()
      return true
    }
    // The key may be in the address (?k=, so a home-screen shortcut made from this page carries it, like every other page of the hub) or in the cookie it sets.
    const k = url.searchParams.get('k') ?? ''
    let setCookie = {}
    if (KEY.test(k)) {
      if (!auth.verify(ip, k).ok) return text(res, 401, `Open this from the ${label} button in the Hub.`) || true
      setCookie = { 'Set-Cookie': `${cookie}=${k}; Path=${base}; HttpOnly; SameSite=Lax; Max-Age=31536000` }
    } else {
      const ck = cookieKey(req)
      if (!KEY.test(ck) || !auth.verify(ip, ck).ok) return text(res, 401, `Open this from the ${label} button in the Hub.`) || true
    }
    if (page) {
      const rel = pathname.slice(base.length + 1)
      if (rel !== '' && rel !== 'index.html') return text(res, 404, 'Not found.') || true
      let made
      try {
        made = page()
      } catch {
        made = { error: `The ${what} could not be built.` }
      }
      if (made.error) return text(res, 404, made.error) || true
      const body = Buffer.from(made.html, 'utf8')
      // a built page may be shown inside the hub's own page and nowhere else
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': body.length, ...setCookie, ...HEAD, 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'self'" })
      res.end(body)
      return true
    }
    if (!dir || !existsSync(dir)) return text(res, 404, `The ${what} folder was not found on this laptop. Set "${setting}" in the Hub settings to the folder that holds it (its index.html).`) || true
    const file = fileFor(dir, pathname.slice(base.length + 1))
    if (!file) return text(res, 404, 'Not found.') || true
    const ext = file.slice(file.lastIndexOf('.')).toLowerCase()
    const body = readFileSync(file)
    res.writeHead(200, { 'Content-Type': TYPES[ext] ?? 'application/octet-stream', 'Content-Length': body.length, ...setCookie, ...HEAD })
    res.end(body)
    return true
  }
  return { handle }
}
