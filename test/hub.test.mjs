import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, describe, test } from 'node:test'
import { createAuth } from '../src/auth.mjs'
import { normalizeConfig } from '../src/config.mjs'
import { classifyAddress } from '../src/net.mjs'
import { chooseRoot, describe as describeProject, findProjects, pull } from '../src/projects.mjs'
import { createHub } from '../src/server.mjs'

const env = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' }
const git = (cwd, ...args) => execFileSync('git', args, { cwd, env, encoding: 'utf8' }).trim()

let base, root, pusher, auth, key, server, port, exited
const call = (path, body, k = key) =>
  fetch(`http://127.0.0.1:${port}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(k ? { Authorization: `Bearer ${k}` } : {}) }, body: JSON.stringify(body ?? {}) })

before(async () => {
  base = mkdtempSync(join(tmpdir(), 'hub-'))
  root = join(base, 'GitHub')
  mkdirSync(root)
  // a pretend GitHub with two projects, each cloned into the root; `pusher` is "another computer"
  for (const name of ['alpha', 'beta']) {
    git(base, 'init', '-q', '--bare', '-b', 'main', `${name}.git`)
    git(base, 'clone', '-q', `${name}.git`, join(root, name))
    writeFileSync(join(root, name, 'a.txt'), '1')
    git(join(root, name), 'add', '.')
    git(join(root, name), 'commit', '-q', '-m', 'first')
    git(join(root, name), 'push', '-q', '-u', 'origin', 'HEAD:main')
  }
  mkdirSync(join(root, 'not-a-repo'))
  pusher = join(base, 'pusher')
  git(base, 'clone', '-q', 'alpha.git', pusher)
  writeFileSync(join(pusher, 'b.txt'), '2')
  git(pusher, 'add', '.')
  git(pusher, 'commit', '-q', '-m', 'second from the phone')
  git(pusher, 'push', '-q')

  auth = createAuth({ file: join(base, 'phones.json') })
  key = auth.add('test').key
  exited = []
  server = createHub({ config: normalizeConfig({ root, allow: ['loopback'] }), auth, selfDir: join(root, 'beta'), exit: (c) => exited.push(c) })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  port = server.address().port
})
after(() => server.close())

describe('projects', () => {
  test('finds only Git folders, and honours the hide list', () => {
    assert.deepEqual(findProjects(root), ['alpha', 'beta'])
    assert.deepEqual(findProjects(root, ['ALPHA']), ['beta'])
    assert.deepEqual(findProjects(join(base, 'nope')), [])
  })
  test('sees that GitHub has a new commit after a fetch', async () => {
    const p = await describeProject(root, 'alpha', true)
    assert.equal(p.behind, 1)
    assert.equal(p.subject, 'first')
    assert.equal(p.fetched, true)
    assert.equal((await describeProject(root, 'beta', true)).behind, 0)
  })
  test('pull fast-forwards, and a second pull changes nothing', async () => {
    const r = await pull(root, 'alpha')
    assert.equal(r.ok, true)
    assert.equal(r.changed, true)
    assert.equal(git(join(root, 'alpha'), 'log', '-1', '--format=%s'), 'second from the phone')
    assert.equal((await pull(root, 'alpha')).changed, false)
  })
  test('a pull never overwrites unsaved work', async () => {
    writeFileSync(join(pusher, 'b.txt'), '3')
    git(pusher, 'commit', '-qam', 'edit b')
    git(pusher, 'push', '-q')
    writeFileSync(join(root, 'alpha', 'b.txt'), 'my own unsaved edit')
    const r = await pull(root, 'alpha')
    assert.equal(r.ok, false)
    assert.equal(execFileSync('cat', [join(root, 'alpha', 'b.txt')], { encoding: 'utf8' }), 'my own unsaved edit')
    assert.equal((await describeProject(root, 'alpha', false)).dirty, 1)
    git(join(root, 'alpha'), 'checkout', '--', '.')
  })
})

describe('server', () => {
  test('refuses a request with no key or a wrong key', async () => {
    assert.equal((await call('/api/projects', {}, '')).status, 401)
    assert.equal((await call('/api/projects', {}, 'x'.repeat(30))).status, 401)
  })
  test('lists projects for a paired phone', async () => {
    const res = await call('/api/projects', { fetch: true })
    assert.equal(res.status, 200)
    assert.deepEqual((await res.json()).projects.map((p) => p.name), ['alpha', 'beta'])
  })
  test('only names it knows can be pulled (no paths)', async () => {
    for (const name of ['../alpha', 'not-a-repo', '..', join(root, 'alpha'), '']) assert.equal((await call('/api/pull', { name })).status, 404, name)
  })
  test('pull works for a known project', async () => {
    const res = await call('/api/pull', { name: 'alpha' })
    assert.equal(res.status, 200)
    assert.equal((await res.json()).result.ok, true)
  })
  test('pull-all reports each project', async () => {
    const data = await (await call('/api/pull-all')).json()
    assert.deepEqual(data.results.map((r) => r.name), ['alpha', 'beta'])
  })
  test('updating the hub itself asks the launcher to restart it', async () => {
    const other = join(base, 'pusher-beta')
    git(base, 'clone', '-q', 'beta.git', other)
    writeFileSync(join(other, 'n.txt'), 'n')
    git(other, 'add', '.')
    git(other, 'commit', '-q', '-m', 'hub update')
    git(other, 'push', '-q')
    await call('/api/pull', { name: 'beta' })
    await new Promise((r) => setTimeout(r, 800))
    assert.deepEqual(exited, [75])
  })
  test('each project says which background program it runs as (or none), so the page can show Restart buttons', async () => {
    const auth2 = createAuth({ file: join(base, 'phones2.json') })
    const key2 = auth2.add('t').key
    const hub = createHub({ config: normalizeConfig({ root, allow: ['loopback'] }), auth: auth2, serviceOf: (n) => (n === 'alpha' ? 'remotetv' : null) })
    await new Promise((r) => hub.listen(0, '127.0.0.1', r))
    try {
      const res = await fetch(`http://127.0.0.1:${hub.address().port}/api/projects`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key2}` }, body: '{}' })
      assert.deepEqual((await res.json()).projects.map((p) => [p.name, p.service]).sort((x, y) => x[0].localeCompare(y[0])), [['alpha', 'remotetv'], ['beta', null]])
    } finally {
      hub.close()
    }
  })
  test('the page files and manifest are served, with a strict policy', async () => {
    const res = await fetch(`http://127.0.0.1:${port}/`)
    assert.equal(res.status, 200)
    assert.match(res.headers.get('content-security-policy'), /default-src 'self'/)
    const html = await res.text()
    assert.match(html, /<title>Vibe Hub<\/title>/)
    assert.match(await (await fetch(`http://127.0.0.1:${port}/app.js`)).text(), /Authorization: `Bearer/)
    assert.match(await (await fetch(`http://127.0.0.1:${port}/app.css`)).text(), /--accent/)
    assert.ok(!/<script>|onclick=|style=/.test(html), 'no inline code')
    const m = await (await fetch(`http://127.0.0.1:${port}/manifest.webmanifest?k=${key}`)).json()
    assert.equal(m.start_url, `/?k=${key}`)
    assert.equal(m.icons.length, 2)
    for (const f of ['icon-192.png', 'icon-512.png', 'apple-touch-icon.png']) {
      const r = await fetch(`http://127.0.0.1:${port}/${f}`)
      assert.equal(r.headers.get('content-type'), 'image/png')
      assert.equal(Buffer.from(await r.arrayBuffer()).subarray(1, 4).toString(), 'PNG', f)
    }
    assert.equal((await (await fetch(`http://127.0.0.1:${port}/manifest.webmanifest?k=bad`)).json()).start_url, '/')
  })
})

describe('network and settings', () => {
  test('classifies addresses', () => {
    assert.equal(classifyAddress('100.101.102.103'), 'tailscale')
    assert.equal(classifyAddress('::ffff:127.0.0.1'), 'loopback')
    assert.equal(classifyAddress('192.168.1.5'), 'lan')
    assert.equal(classifyAddress('8.8.8.8'), 'other')
  })
  test('settings fall back to safe defaults', () => {
    const c = normalizeConfig({ port: 80, allow: ['everyone'], root: '  ' })
    assert.equal(c.port, 8800)
    assert.deepEqual(c.allow, ['loopback', 'tailscale'])
    assert.ok(c.root.length > 3)
  })
})

describe('projects folder fallback', () => {
  test('an empty or wrong projects folder falls back to the folder the hub lives in', () => {
    const empty = mkdtempSync(join(tmpdir(), 'empty-'))
    assert.deepEqual(chooseRoot(empty, [], root), { root, changed: true })
    assert.deepEqual(chooseRoot(root, [], empty), { root, changed: false }, 'a folder with projects is kept')
    assert.deepEqual(chooseRoot(empty, [], empty), { root: empty, changed: false }, 'nothing better to use')
    assert.deepEqual(chooseRoot(join(empty, 'missing'), [], root), { root, changed: true })
  })
})

describe('pull explains itself and links an unlinked branch', () => {
  const clone = (name) => {
    const dir = join(base, `c-${name}`)
    git(base, 'clone', '-q', 'alpha.git', dir)
    return dir
  }
  test('a branch with no link to GitHub gets linked to the same-named branch, then pulls', async () => {
    const dir = clone('nolink')
    git(dir, 'branch', '--unset-upstream')
    const r = await pull(base, 'c-nolink')
    assert.equal(r.ok, true, r.message)
    assert.equal(git(dir, 'rev-parse', '--abbrev-ref', '@{u}'), 'origin/main')
  })
  test('a branch that is not on GitHub says which branches are', async () => {
    const dir = clone('nobranch')
    git(dir, 'checkout', '-q', '-b', 'lonely')
    const r = await pull(base, 'c-nobranch')
    assert.equal(r.ok, false)
    assert.match(r.message, /"lonely" does not exist on GitHub.*GitHub has: main/s)
  })
  test('unsaved changes in the way are explained in plain words', async () => {
    const dir = clone('dirty')
    git(dir, 'reset', '-q', '--hard', 'HEAD~1')
    writeFileSync(join(dir, 'b.txt'), 'my own edit')
    const r = await pull(base, 'c-dirty')
    assert.equal(r.ok, false)
    assert.match(r.message, /not saved in Git/)
  })
  test('explain recognises the usual Git messages', async () => {
    const { explain } = await import('../src/projects.mjs')
    assert.match(explain('fatal: Not possible to fast-forward, aborting.'), /commits on the laptop/)
    assert.match(explain('fatal: unable to access: Could not resolve host: github.com'), /reach GitHub/)
    assert.match(explain('fatal: detected dubious ownership in repository'), /safe\.directory/)
    assert.equal(explain('all fine'), '')
  })
})

describe('projects: newest edit first, whole commit title kept', () => {
  test('the list is sorted by the last commit, and a long commit title is not cut', async () => {
    const root2 = mkdtempSync(join(tmpdir(), 'sort-'))
    const make = (name, date, title) => {
      const dir = join(root2, name)
      mkdirSync(dir)
      git(dir, 'init', '-q', '-b', 'main')
      writeFileSync(join(dir, 'a.txt'), '1')
      git(dir, 'add', '.')
      execFileSync('git', ['-C', dir, 'commit', '-q', '-m', title], { env: { ...env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date } })
    }
    const longTitle = `A very long commit title ${'that goes on and on '.repeat(10)}the end`
    make('old-project', '2024-01-01T10:00:00Z', 'old')
    make('new-project', '2026-06-01T10:00:00Z', longTitle)
    make('middle-project', '2025-03-01T10:00:00Z', 'middle')
    const a2 = createAuth({ file: join(root2, 'phones.json') })
    const k2 = a2.add('t').key
    const s2 = createHub({ config: normalizeConfig({ root: root2, allow: ['loopback'] }), auth: a2 })
    await new Promise((r) => s2.listen(0, '127.0.0.1', r))
    const res = await (await fetch(`http://127.0.0.1:${s2.address().port}/api/projects`, { method: 'POST', headers: { Authorization: `Bearer ${k2}`, 'Content-Type': 'application/json' }, body: '{}' })).json()
    assert.deepEqual(res.projects.map((p) => p.name), ['new-project', 'middle-project', 'old-project'])
    assert.equal(res.projects[0].subject, longTitle, 'the whole title, not cut')
    assert.ok(res.projects[0].subject.length > 120)
    assert.ok(res.projects[0].ct > res.projects[1].ct && res.projects[1].ct > res.projects[2].ct)
    s2.close()
  })
})
