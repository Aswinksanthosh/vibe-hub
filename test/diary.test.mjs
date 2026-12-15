import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, describe, test } from 'node:test'
import { createAuth } from '../src/auth.mjs'
import { normalizeConfig } from '../src/config.mjs'
import { fileFor } from '../src/diary.mjs'
import { createHub } from '../src/server.mjs'

describe('the diary app served from the laptop', () => {
  let base, dir, server, port, key
  before(async () => {
    base = mkdtempSync(join(tmpdir(), 'dy-'))
    dir = join(base, 'vault-01', 'diary-app')
    mkdirSync(join(dir, 'css'), { recursive: true })
    mkdirSync(join(base, 'hub'))
    mkdirSync(join(base, 'vault-01', 'pr-notes'))
    writeFileSync(join(base, 'vault-01', 'pr-notes', 'index.html'), '<h1>my pr plan</h1>')
    mkdirSync(join(base, 'project-manager', 'board', 'out'), { recursive: true })
    writeFileSync(join(base, 'project-manager', 'board', 'out', 'index.html'), '<h1>my board</h1>')
    writeFileSync(join(dir, 'index.html'), '<h1>my diary</h1>')
    writeFileSync(join(dir, 'css', 'a.css'), 'body{}')
    writeFileSync(join(dir, '.secret'), 'nope')
    writeFileSync(join(base, 'outside.txt'), 'outside')
    try {
      symlinkSync(join(base, 'outside.txt'), join(dir, 'link.txt'))
    } catch {
      // no symlinks here
    }
    const auth = createAuth({ file: join(base, 'p.json') })
    key = auth.add('t').key
    server = createHub({ config: normalizeConfig({ root: base, allow: ['loopback'], diaryDir: dir }), auth, selfDir: join(base, 'hub') })
    await new Promise((r) => server.listen(0, '127.0.0.1', r))
    port = server.address().port
  })
  after(() => server.close())
  const get = (path, headers = {}) => fetch(`http://127.0.0.1:${port}${path}`, { redirect: 'manual', headers })

  test('a path can never leave the folder or reach hidden files', () => {
    assert.ok(fileFor(dir, '').endsWith('index.html'))
    assert.ok(fileFor(dir, 'css/a.css').endsWith('a.css'))
    for (const bad of ['../outside.txt', '%2e%2e/outside.txt', '.secret', 'css/../../outside.txt', 'link.txt', 'css\\a.css', 'nope.html', '%00']) assert.equal(fileFor(dir, bad), null, bad)
  })
  test('without the key nothing is served; the key in the address opens the page right away (so a home-screen shortcut keeps it) and also sets a cookie', async () => {
    assert.equal((await get('/diary/')).status, 401)
    assert.equal((await get('/diary/?k=' + 'x'.repeat(30))).status, 401, 'a wrong key')
    const r = await get(`/diary/?k=${key}`)
    assert.equal(r.status, 200, 'served straight away, the key stays in the address')
    assert.match(await r.clone().text(), /my diary/)
    const slash = await get(`/diary?k=${key}`)
    assert.equal(slash.headers.get('location'), `/diary/?k=${key}`, 'the key goes along when the slash is added')
    const cookie = /vhd=[^;]+/.exec(r.headers.get('set-cookie'))[0]
    assert.match(r.headers.get('set-cookie'), /HttpOnly/)
    const page = await get('/diary/', { cookie })
    assert.equal(page.status, 200)
    assert.match(await page.text(), /my diary/)
    assert.equal(page.headers.get('cache-control'), 'no-store')
    assert.equal((await get('/diary/css/a.css', { cookie })).headers.get('content-type'), 'text/css; charset=utf-8')
    assert.equal((await get('/diary/.secret', { cookie })).status, 404)
    assert.equal((await get('/diary/..%2foutside.txt', { cookie })).status, 404)
  })
  test('the PR plan page works the same way, with its own address and cookie', async () => {
    assert.equal((await get('/prplan/')).status, 401)
    assert.equal((await get('/prplan/?k=' + 'x'.repeat(30))).status, 401, 'a wrong key')
    const r = await get(`/prplan/?k=${key}`)
    assert.equal(r.status, 200)
    assert.match(await r.clone().text(), /my pr plan/)
    const cookie = /vhp=[^;]+/.exec(r.headers.get('set-cookie'))[0]
    assert.match(r.headers.get('set-cookie'), /Path=\/prplan; HttpOnly/)
    const page = await get('/prplan/', { cookie })
    assert.equal(page.status, 200)
    assert.match(await page.text(), /my pr plan/)
    assert.equal((await get('/prplan/', { cookie: cookie.replace('vhp', 'vhd') })).status, 401, 'the diary cookie does not open it')
    assert.equal((await get('/prplan/..%2foutside.txt', { cookie })).status, 404)
  })
  test('the projects board works the same way, found next to the hub, with its own address and cookie', async () => {
    assert.equal((await get('/board/')).status, 401)
    assert.equal((await get('/board/?k=' + 'x'.repeat(30))).status, 401, 'a wrong key')
    const r = await get(`/board/?k=${key}`)
    assert.equal(r.status, 200)
    assert.match(await r.clone().text(), /my board/)
    const cookie = /vhb=[^;]+/.exec(r.headers.get('set-cookie'))[0]
    assert.match(r.headers.get('set-cookie'), /Path=\/board; HttpOnly/)
    const page = await get('/board/', { cookie })
    assert.equal(page.status, 200)
    assert.equal(page.headers.get('cache-control'), 'no-store')
    assert.equal((await get('/board/', { cookie: cookie.replace('vhb', 'vhd') })).status, 401, 'the diary cookie does not open it')
    assert.equal((await get('/board/..%2foutside.txt', { cookie })).status, 404)
    assert.equal((await get('/board/.secret', { cookie })).status, 404)
  })
  test('a missing board folder says what to set, and the setting is kept by the config', async () => {
    const lone = mkdtempSync(join(tmpdir(), 'bd-'))
    mkdirSync(join(lone, 'hub'))
    const auth = createAuth({ file: join(lone, 'p.json') })
    const k = auth.add('t').key
    const hub = createHub({ config: normalizeConfig({ root: lone, allow: ['loopback'] }), auth, selfDir: join(lone, 'hub') })
    await new Promise((r) => hub.listen(0, '127.0.0.1', r))
    const res = await fetch(`http://127.0.0.1:${hub.address().port}/board/?k=${k}`)
    assert.equal(res.status, 404)
    assert.match(await res.text(), /boardDir/)
    hub.close()
    assert.equal(normalizeConfig({ boardDir: 'D:\\x' }).boardDir, 'D:\\x')
    assert.equal(normalizeConfig({ boardDir: 5 }).boardDir, '')
  })
  test('the hub keeps working beside it', async () => {
    assert.equal((await get('/health')).status, 200)
  })
})
