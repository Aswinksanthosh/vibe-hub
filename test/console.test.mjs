import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, describe, test } from 'node:test'
import { createAuth } from '../src/auth.mjs'
import { normalizeConfig } from '../src/config.mjs'
import { createHub } from '../src/server.mjs'
import { createShell } from '../src/shell.mjs'

let server, port, key, root, calls, offServer, offPort
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const call = (path, body, k = key, p = port) => fetch(`http://127.0.0.1:${p}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(k ? { Authorization: `Bearer ${k}` } : {}) }, body: JSON.stringify(body ?? {}) })

before(async () => {
  const base = mkdtempSync(join(tmpdir(), 'con-'))
  root = join(base, 'GitHub')
  mkdirSync(root)
  mkdirSync(join(root, 'alpha'))
  execFileSync('git', ['init', '-q', join(root, 'alpha')])
  const auth = createAuth({ file: join(base, 'p.json') })
  key = auth.add('t').key
  calls = []
  const adminCall = async (op, body) => {
    calls.push([op, body])
    return op === 'status' ? { status: 200, data: { pinSet: true, armed: false, until: 0 } } : { status: 403, data: { error: 'Admin mode is off.' } }
  }
  const config = normalizeConfig({ root, allow: ['loopback'] })
  server = createHub({ config, auth, shell: createShell({ defaultDir: root }), adminCall })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  port = server.address().port
  offServer = createHub({ config: normalizeConfig({ root, allow: ['loopback'], console: false }), auth, shell: createShell({ defaultDir: root }), adminCall })
  await new Promise((r) => offServer.listen(0, '127.0.0.1', r))
  offPort = offServer.address().port
})
after(() => {
  server.close()
  offServer.close()
})

describe('console (normal rights)', () => {
  test('needs a paired phone', async () => {
    assert.equal((await call('/api/shell/start', { command: 'echo x' }, '')).status, 401)
    assert.equal((await call('/api/admin/status', {}, '')).status, 401)
  })
  test('runs a command in the projects folder or in a listed project, and shows the output', async () => {
    const a = await (await call('/api/shell/start', { command: 'pwd' })).json()
    await wait(300)
    assert.match((await (await call('/api/shell/job', { id: a.id })).json()).text, /GitHub\s*$/m)
    const b = await (await call('/api/shell/start', { command: 'pwd', project: 'alpha' })).json()
    await wait(300)
    assert.match((await (await call('/api/shell/job', { id: b.id })).json()).text, /GitHub\/alpha/)
  })
  test('a project must be in the hub\'s own list (no paths)', async () => {
    for (const project of ['../', '..', '/etc', 'nope', 'alpha/../..']) assert.equal((await call('/api/shell/start', { command: 'pwd', project })).status, 404, project)
  })
  test('answers a prompt, stops a command, lists recent ones', async () => {
    const { id } = await (await call('/api/shell/start', { command: 'printf "go? "; read a; echo "said $a"' })).json()
    await wait(200)
    assert.equal((await (await call('/api/shell/stdin', { id, text: 'y' })).json()).ok, true)
    await wait(300)
    assert.match((await (await call('/api/shell/job', { id })).json()).text, /said y/)
    const s = await (await call('/api/shell/start', { command: 'sleep 20' })).json()
    await wait(100)
    assert.equal((await (await call('/api/shell/kill', { id: s.id })).json()).ok, true)
    assert.ok((await (await call('/api/shell/list')).json()).jobs.length >= 3)
  })
  test('empty command and unknown ids are reported', async () => {
    assert.equal((await call('/api/shell/start', { command: '  ' })).status, 400)
    assert.equal((await call('/api/shell/job', { id: 'nope' })).status, 404)
  })
  test('can be switched off in the settings', async () => {
    assert.equal((await call('/api/shell/start', { command: 'echo x' }, key, offPort)).status, 404)
    assert.equal((await call('/api/admin/status', {}, key, offPort)).status, 404)
  })
})

describe('console (admin through the helper)', () => {
  test('only known operations are passed on', async () => {
    assert.equal((await call('/api/admin/delete-everything', {})).status, 404)
    assert.equal((await call('/api/admin/shell%2Flist', {})).status, 404)
    assert.deepEqual(calls.filter(([op]) => !['status'].includes(op)), [])
  })
  test('status and refusals from the helper come straight back', async () => {
    assert.equal((await (await call('/api/admin/status')).json()).pinSet, true)
    const r = await call('/api/admin/shell/job', { token: 't', id: 'x' })
    assert.equal(r.status, 403)
  })
  test('the project name becomes a real folder before it goes to the helper, and bad names never reach it', async () => {
    calls.length = 0
    await call('/api/admin/shell/start', { token: 't', command: 'dir', project: 'alpha' })
    assert.equal(calls[0][0], 'shell/start')
    assert.equal(calls[0][1].dir, join(root, 'alpha'))
    assert.equal(calls[0][1].project, undefined)
    calls.length = 0
    assert.equal((await call('/api/admin/shell/start', { token: 't', command: 'dir', project: '../..' })).status, 404)
    assert.deepEqual(calls, [])
  })
})
