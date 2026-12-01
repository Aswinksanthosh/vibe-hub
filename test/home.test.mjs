import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, describe, test } from 'node:test'
import { createAuth } from '../src/auth.mjs'
import { normalizeConfig } from '../src/config.mjs'
import { iconText, makeIcon } from '../src/icon.mjs'
import { createLinks, keyFromPaste } from '../src/links.mjs'
import { THEMES, resolveTheme } from '../src/themes.mjs'
import { createHub } from '../src/server.mjs'

const KEY = 'AbCdEfGhIjKlMnOpQrStUvWx_-12'
const PORTS = { remotepc: 8791, remotetv: 8793, vibeedit: 8802 }
const NAMES = { remotepc: 'Remote PC', remotetv: 'Remote TV', vibeedit: 'Vibe Edit' }

describe('links and themes (pure)', () => {
  test('a pasted address gives only its key, and only for that program\'s own port', () => {
    assert.equal(keyFromPaste(`http://100.1.2.3:8802/?k=${KEY}`, 8802), KEY)
    assert.equal(keyFromPaste(KEY, 8802), KEY)
    assert.equal(keyFromPaste(`http://100.1.2.3:8791/?k=${KEY}`, 8802), null, 'another program\'s address')
    assert.equal(keyFromPaste('javascript:alert(1)', 8802), null)
    assert.equal(keyFromPaste(`ftp://x:8802/?k=${KEY}`, 8802), null)
    assert.equal(keyFromPaste('http://x:8802/?k=short', 8802), null)
    assert.equal(keyFromPaste('', 8802), null)
  })
  test('every theme is different, and auto picks one from the laptop name (always the same for the same name)', () => {
    assert.equal(new Set(THEMES.map((t) => t.accent)).size, THEMES.length)
    assert.equal(resolveTheme('auto', 'ROG').id, resolveTheme('auto', 'ROG').id)
    assert.equal(resolveTheme('tactical', 'x').id, 'tactical')
    assert.ok(THEMES.some((t) => t.id === resolveTheme('nonsense', 'ASUS').id))
  })
  test('the icon is a real PNG of the right size, in the theme colour, with the letter', () => {
    const png = makeIcon(192, '#ff2bd6', '#0c0716', 'ROG')
    assert.deepEqual([...png.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    assert.equal(png.readUInt32BE(16), 192)
    assert.equal(png.readUInt32BE(20), 192)
    assert.notDeepEqual(makeIcon(192, '#9bb35b', '#0c100a', 'R'), png)
    assert.notDeepEqual(makeIcon(192, '#ff2bd6', '#0c0716', 'A'), png)
    assert.equal(iconText('Tuf'), 'TUF')
    assert.equal(iconText('ROG'), 'ROG')
    assert.equal(iconText('rog strix g16'), 'RSG')
    assert.equal(iconText('Zephyrus'), 'Z')
    assert.equal(iconText('--'), 'V')
    assert.notDeepEqual(makeIcon(192, '#ff8a3d', '#140d08', 'TUF'), makeIcon(192, '#ff8a3d', '#140d08', 'T'))
  })
})

describe('home routes', () => {
  let server, port, key, saved, dir, config, editAuth, hubAuth, pcAuth
  before(async () => {
    dir = mkdtempSync(join(tmpdir(), 'home-'))
    const auth = createAuth({ file: join(dir, 'phones.json') })
    key = auth.add('t').key
    hubAuth = auth
    editAuth = createAuth({ file: join(dir, 'edit-phones.json') })
    pcAuth = createAuth({ file: join(dir, 'pc-phones.json') })
    pcAuth.add('Old phone')
    editAuth.add('Pixel')
    editAuth.add('iPad')
    saved = []
    config = normalizeConfig({ root: dir, allow: ['loopback'], name: 'ROG', theme: 'neon' })
    const services = {
      state: async () => ({ supported: true, services: Object.keys(PORTS).map((id) => ({ id, name: NAMES[id], installed: true, running: id !== 'remotetv' })), startup: { remotepc: true, remotetv: false, vibeedit: true } }),
      setStartup: async (id, on) => (PORTS[id] ? { ok: true, enabled: on, message: 'done' } : { ok: false, message: 'That program has no switch.' }),
      info: (id) => (PORTS[id] ? { id, name: NAMES[id], port: PORTS[id] } : null),
    }
    server = createHub({ config, auth, editAuth, pcAuth, services, links: createLinks({ file: join(dir, 'links.json') }), saveSettings: (p) => saved.push(p) })
    await new Promise((r) => server.listen(0, '127.0.0.1', r))
    port = server.address().port
  })
  after(() => server.close())
  const call = (path, body = {}, k = key) => fetch(`http://127.0.0.1:${port}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(k ? { Authorization: `Bearer ${k}` } : {}) }, body: JSON.stringify(body) })

  test('the theme, icons and shortcut name follow the laptop\'s own settings', async () => {
    const css = await (await fetch(`http://127.0.0.1:${port}/theme.css`)).text()
    assert.match(css, /--accent:#ff2bd6/)
    const icon = await fetch(`http://127.0.0.1:${port}/icon-192.png`)
    assert.equal(icon.headers.get('content-type'), 'image/png')
    assert.equal(Buffer.from(await icon.arrayBuffer()).readUInt32BE(16), 192)
    const m = await (await fetch(`http://127.0.0.1:${port}/manifest.webmanifest`)).json()
    assert.equal(m.name, 'Vibe Hub · ROG')
    assert.equal(m.short_name, 'ROG')
    assert.equal(m.theme_color, '#0c0716')
  })
  test('name and colour are set from the phone (validated) and saved', async () => {
    assert.equal((await call('/api/laptop/get', {}, '')).status, 401)
    const get = await (await call('/api/laptop/get')).json()
    assert.deepEqual([get.name, get.theme], ['ROG', 'neon'])
    assert.equal((await call('/api/laptop/set', { name: 'Asus <b>2</b>', theme: 'tactical' })).status, 200)
    assert.deepEqual(saved.at(-1), { name: 'Asus b2b', theme: 'tactical' })
    const css = await (await fetch(`http://127.0.0.1:${port}/theme.css`)).text()
    assert.match(css, /--accent:#9bb35b/)
    assert.equal((await call('/api/laptop/set', { name: 'x', theme: 'rainbow' })).status, 400)
    await call('/api/laptop/set', { name: 'ROG', theme: 'neon' })
  })
  test('program links: paste once, rebuilt from the address the phone uses now, nothing else is accepted', async () => {
    let list = (await (await call('/api/links/list')).json()).items
    assert.deepEqual(list.map((i) => [i.id, i.running, i.url, i.startup]), [['remotepc', true, '', true], ['remotetv', false, '', false], ['vibeedit', true, '', true]])
    const wrong = await call('/api/links/set', { id: 'vibeedit', url: `http://100.1.1.1:8791/?k=${KEY}` })
    assert.equal(wrong.status, 400)
    assert.equal((await call('/api/links/set', { id: 'hub', url: `http://x:8800/?k=${KEY}` })).status, 400)
    assert.equal((await call('/api/links/set', { id: '../etc', url: KEY })).status, 400)
    assert.equal((await call('/api/links/set', { id: 'vibeedit', url: `http://100.9.9.9:8802/?k=${KEY}&evil=1` })).status, 200)
    list = (await (await call('/api/links/list')).json()).items
    assert.equal(list.find((i) => i.id === 'vibeedit').url, `http://127.0.0.1:8802/?k=${KEY}`, 'the host comes from this request, the port is the program\'s own')
    assert.equal(readFileSync(join(dir, 'links.json'), 'utf8').includes('100.9.9.9'), false, 'only the key is stored')
    await call('/api/links/clear', { id: 'vibeedit' })
    assert.equal((await (await call('/api/links/list')).json()).items.find((i) => i.id === 'vibeedit').url, '')
  })
  test('the start-at-login switch works for programs, never for the hub', async () => {
    const ok = await call('/api/services/startup', { id: 'remotetv', on: true })
    assert.equal(ok.status, 200)
    assert.equal((await ok.json()).enabled, true)
    assert.equal((await call('/api/services/startup', { id: 'hub', on: false })).status, 400)
    assert.equal((await call('/api/services/startup', { id: 'remotetv', on: false }, '')).status, 401)
  })
  test('paired phones of the hub and of Vibe Edit can be forgotten (one or all), and the current phone is marked', async () => {
    const d = await (await call('/api/devices/list')).json()
    assert.deepEqual(d.apps.map((a) => [a.id, a.phones.length]), [['hub', 1], ['edit', 2], ['pc', 1]])
    assert.equal(d.thisId, d.apps[0].phones[0].id)
    assert.equal(JSON.stringify(d).includes('hash'), false, 'no key fingerprints are sent')
    const pixel = d.apps[1].phones.find((p) => p.label === 'Pixel')
    assert.equal((await (await call('/api/devices/forget', { app: 'edit', id: pixel.id })).json()).forgot, 1)
    assert.deepEqual(editAuth.list().map((p) => p.label), ['iPad'])
    assert.equal((await call('/api/devices/forget', { app: 'nope', id: 'x' })).status, 400)
    assert.equal((await call('/api/devices/list', {}, '')).status, 401)
    assert.equal((await (await call('/api/devices/forget-all', { app: 'edit' })).json()).forgot, 1)
    assert.equal(editAuth.list().length, 0)
    assert.equal(hubAuth.list().length, 1, 'the hub\'s own phones were not touched')
  })
  test('Vibe Edit\'s Open button can be set up automatically (the hub pairs itself there), and dies with its pairing', async () => {
    const items = (await (await call('/api/links/list')).json()).items
    assert.deepEqual(items.map((i) => [i.id, i.auto]), [['remotepc', true], ['remotetv', false], ['vibeedit', true]])
    assert.equal((await call('/api/links/auto', { id: 'remotetv' })).status, 400, 'Remote TV is a separate program')
    const before = editAuth.list().length
    assert.equal((await call('/api/links/auto', { id: 'vibeedit' })).status, 200)
    assert.equal(editAuth.list().length, before + 1)
    const url = (await (await call('/api/links/list')).json()).items.find((i) => i.id === 'vibeedit').url
    assert.match(url, /^http:\/\/127\.0\.0\.1:8802\/\?k=[\w-]{20,}$/)
    const k = url.split('k=')[1]
    assert.equal(editAuth.verify('1.1.1.1', k).ok, true, 'the key really works in Vibe Edit')
    const mine = editAuth.list().find((p) => p.label === 'Vibe Hub link')
    await call('/api/devices/forget', { app: 'edit', id: mine.id })
    assert.equal((await (await call('/api/links/list')).json()).items.find((i) => i.id === 'vibeedit').url, '', 'forgotten: the dead link is removed')
  })
  test('the built-in Remote PC gets its Open button the same way, and forgetting its phones works', async () => {
    const before = pcAuth.list().length
    assert.equal((await call('/api/links/auto', { id: 'remotepc' })).status, 200)
    assert.equal(pcAuth.list().length, before + 1)
    const item = (await (await call('/api/links/list')).json()).items.find((i) => i.id === 'remotepc')
    assert.match(item.url, /^http:\/\/127\.0\.0\.1:8791\/\?k=[\w-]{20,}$/)
    assert.equal(pcAuth.verify('1.1.1.1', item.url.split('k=')[1]).ok, true)
    assert.equal((await (await call('/api/devices/forget-all', { app: 'pc' })).json()).forgot, before + 1)
    assert.equal(pcAuth.list().length, 0)
    assert.equal((await (await call('/api/links/list')).json()).items.find((i) => i.id === 'remotepc').url, '', 'its saved link is removed with its pairing')
  })
  test('the page has the Home tab, its script and the theme sheet', async () => {
    const html = await (await fetch(`http://127.0.0.1:${port}/`)).text()
    assert.match(html, /data-tab="home"/)
    assert.match(html, /theme\.css/)
    assert.equal((await fetch(`http://127.0.0.1:${port}/home.js`)).status, 200)
  })
})
