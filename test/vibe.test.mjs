import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, describe, test } from 'node:test'
import { createAuth } from '../src/auth.mjs'
import { normalizeConfig } from '../src/config.mjs'
import { createHub } from '../src/server.mjs'
import { checkUrl, createVibe } from '../src/vibe.mjs'

describe('checkUrl', () => {
  test('accepts normal links from known sites', () => {
    assert.equal(checkUrl('https://www.instagram.com/reel/Cabc123/?igsh=x').url, 'https://www.instagram.com/reel/Cabc123/?igsh=x')
    assert.ok(checkUrl('https://youtu.be/abc').url)
    assert.ok(checkUrl('  https://vm.tiktok.com/ZM123/  ').url)
  })
  test('refuses file paths, other sites, home-network addresses, tricks and options', () => {
    for (const bad of ['', 'C:\\Users\\me\\video.mp4', '/etc/passwd', 'file:///etc/passwd', 'http://192.168.1.1/x', 'http://localhost:8800/', 'https://evil.com/instagram.com',
      'https://instagram.com.evil.com/x', 'https://user:pw@instagram.com/x', '--help', '-o /tmp/x', `https://instagram.com/${'a'.repeat(600)}`]) assert.ok(checkUrl(bad).error, bad)
  })
})

let dir, fake, auth, key, server, port
const call = (path, body) => fetch(`http://127.0.0.1:${port}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` }, body: JSON.stringify(body ?? {}) })
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
async function finished(id) {
  for (let i = 0; i < 60; i++) {
    const j = await (await call('/api/vibe/job', { id })).json()
    if (j.status !== 'running') return j
    await wait(100)
  }
  throw new Error('job never finished')
}

before(async () => {
  const base = mkdtempSync(join(tmpdir(), 'vibe-'))
  dir = join(base, 'vibe-edit')
  mkdirSync(join(dir, 'out', 'abcdef12'), { recursive: true })
  writeFileSync(join(dir, 'vibe.py'), '')
  writeFileSync(join(dir, 'out', 'abcdef12', 'report.md'), '# Old reel\nbody\n')
  mkdirSync(join(dir, 'out', '..hidden'), { recursive: true })
  fake = join(base, 'fake-vibe.mjs')
  writeFileSync(fake, `const a = process.argv.slice(2)
if (a[4].includes('fail')) { console.error('login required'); process.exit(1) }
console.error('measuring ...')
setTimeout(() => console.log('# Fake report\\nargs: ' + JSON.stringify(a)), 400)
`)
  auth = createAuth({ file: join(base, 'phones.json') })
  key = auth.add('t').key
  const vibe = createVibe({ dir, command: [process.execPath, fake] })
  server = createHub({ config: normalizeConfig({ root: base, allow: ['loopback'] }), auth, vibe })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  port = server.address().port
})
after(() => server.close())

describe('vibe api', () => {
  test('state lists earlier reports (and ignores odd folders)', async () => {
    const s = await (await call('/api/vibe/state')).json()
    assert.equal(s.available, true)
    assert.deepEqual(s.reports.map((r) => r.title), ['Old reel'])
    assert.equal(s.running, null)
  })
  test('refuses bad links with a 400 and starts nothing', async () => {
    for (const url of ['C:\\x.mp4', 'https://example.com/v', '--help']) assert.equal((await call('/api/vibe/analyze', { url })).status, 400, url)
    assert.equal((await call('/api/vibe/analyze', { url: 'https://youtu.be/x', lang: 'fr' })).status, 400)
  })
  test('runs a job, shows progress, then returns the report; the link is a single argument after --', async () => {
    const r = await call('/api/vibe/analyze', { url: 'https://www.instagram.com/reel/ok/', lang: 'ml' })
    assert.equal(r.status, 200)
    const { id } = await r.json()
    await wait(150)
    const mid = await (await call('/api/vibe/job', { id })).json()
    assert.equal(mid.status, 'running')
    assert.match(mid.progress, /measuring/)
    assert.equal((await call('/api/vibe/analyze', { url: 'https://youtu.be/second' })).status, 400, 'one at a time')
    const done = await finished(id)
    assert.equal(done.status, 'done')
    assert.match(done.report, /# Fake report/)
    assert.deepEqual(JSON.parse(done.report.split('args: ')[1]), ['analyze', '--lang', 'ml', '--', 'https://www.instagram.com/reel/ok/'])
  })
  test('a failing job reports the error text', async () => {
    const { id } = await (await call('/api/vibe/analyze', { url: 'https://www.instagram.com/reel/fail/' })).json()
    const j = await finished(id)
    assert.equal(j.status, 'error')
    assert.match(j.error, /login required/)
  })
  test('reports are read only by an 8-character id', async () => {
    assert.match((await (await call('/api/vibe/report', { id: 'abcdef12' })).json()).report, /Old reel/)
    for (const id of ['../../etc', '..hidden', 'zzzzzzzz', '']) assert.equal((await call('/api/vibe/report', { id })).status, 404, id)
  })
  test('needs a paired phone', async () => {
    const res = await fetch(`http://127.0.0.1:${port}/api/vibe/state`, { method: 'POST', body: '{}' })
    assert.equal(res.status, 401)
  })
})
