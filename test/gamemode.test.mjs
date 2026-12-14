import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createGameMode } from '../src/gamemode.mjs'

// a pretend systemctl: `active` flips on start/stop; `deny` makes changes fail like a missing polkit rule
function fake({ active = true, deny = false, hasSddm = true } = {}) {
  const calls = []
  const run = async (file, args) => {
    calls.push([file, ...args])
    if (args[0] === '--version') return { ok: true, out: 'systemd 256' }
    if (args[0] === 'cat') return { ok: hasSddm, out: '', err: '' }
    if (args[0] === 'is-active') return { ok: active, out: active ? 'active' : 'inactive' }
    const verb = args[1]
    if (deny) return { ok: false, out: '', err: 'Failed to stop sddm.service: Interactive authentication required.' }
    active = verb === 'start'
    return { ok: true, out: '' }
  }
  return { run, calls }
}

test('only runs on Linux with an sddm login screen', async () => {
  assert.equal((await createGameMode({ run: fake().run, platform: 'win32' }).status()).supported, false)
  assert.equal((await createGameMode({ run: fake({ hasSddm: false }).run, platform: 'linux' }).status()).supported, false)
})

test('stop and start use the two fixed commands and report the new state', async () => {
  const f = fake({ active: true })
  const g = createGameMode({ run: f.run, platform: 'linux' })
  const stopped = await g.stop()
  assert.equal(stopped.active, false)
  assert.deepEqual(f.calls.find((c) => c[2] === 'stop'), ['systemctl', '--no-ask-password', 'stop', 'sddm.service'])
  const started = await g.start()
  assert.equal(started.active, true)
  assert.deepEqual(f.calls.find((c) => c[2] === 'start'), ['systemctl', '--no-ask-password', 'start', 'sddm.service'])
})

test('doing it twice changes nothing the second time', async () => {
  const f = fake({ active: false })
  const r = await createGameMode({ run: f.run, platform: 'linux' }).stop()
  assert.match(r.message, /already stopped/)
  assert.ok(!f.calls.some((c) => c[2] === 'stop'))
})

test('a missing polkit rule is explained in plain words', async () => {
  const r = await createGameMode({ run: fake({ deny: true }).run, platform: 'linux' }).stop()
  assert.match(r.error, /allow-gaming-switch\.sh/)
})

// the routes: a pairing key is needed, and the phone sends nothing that reaches a command
import { mkdtempSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createAuth } from '../src/auth.mjs'
import { normalizeConfig } from '../src/config.mjs'
import { createHub } from '../src/server.mjs'

test('the /api/gaming routes need a key and only accept state, stop and start', async () => {
  const base = mkdtempSync(join(tmpdir(), 'gm-'))
  mkdirSync(join(base, 'GitHub'))
  const auth = createAuth({ file: join(base, 'phones.json') })
  const key = auth.add('t').key
  const f = fake({ active: true })
  const server = createHub({ config: normalizeConfig({ root: join(base, 'GitHub'), allow: ['loopback'] }), auth, gaming: createGameMode({ run: f.run, platform: 'linux' }) })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const call = (path, k = key) => fetch(`http://127.0.0.1:${server.address().port}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(k ? { Authorization: `Bearer ${k}` } : {}) }, body: '{"unit":"evil.service","verb":"poweroff"}' })
  try {
    assert.equal((await call('/api/gaming/stop', null)).status, 401)
    assert.equal((await call('/api/gaming/poweroff')).status, 404)
    const r = await call('/api/gaming/stop')
    assert.equal(r.status, 200)
    assert.equal((await r.json()).active, false)
    assert.ok(f.calls.every((c) => !c.join(' ').includes('evil') && !c.join(' ').includes('poweroff')))
  } finally {
    server.close()
  }
})
