import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, describe, test } from 'node:test'
import { createAuth } from '../src/auth.mjs'
import { normalizeConfig } from '../src/config.mjs'
import { createPin } from '../src/pc/pin.mjs'
import { createPcApi } from '../src/pc/server.mjs'
import { createHub } from '../src/server.mjs'

describe('the PC controls inside the hub (/api/pc/*)', () => {
  let server, port, key, pin, ran, clip
  before(async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pcm-'))
    const auth = createAuth({ file: join(dir, 'phones.json') })
    key = auth.add('Phone').key
    pin = createPin({ file: join(dir, 'pin.json') })
    ran = []
    clip = ''
    const actions = {
      info: async () => ({ name: 'Test PC', games: ['Hades'], apps: ['Spotify'], headphones: [], outputs: [], buttons: [], steam: { user: 'x', playing: '', accounts: [] } }),
      run: async (a, arg) => (ran.push([a, arg]), `did ${a}`),
      clipboardSet: async (t) => ((clip = t), 'Copied.'),
      clipboardGet: async () => clip,
      avatar: async () => null,
      gameArt: async () => null,
    }
    const pc = { api: createPcApi({ auth, pin, actions, config: { allow: ['loopback'] }, version: '9.9' }) }
    server = createHub({ config: normalizeConfig({ root: dir, allow: ['loopback'] }), auth, pc })
    await new Promise((r) => server.listen(0, '127.0.0.1', r))
    port = server.address().port
  })
  after(() => server.close())
  const call = (path, body = {}, headers = {}, k = key) => fetch(`http://127.0.0.1:${port}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(k ? { Authorization: `Bearer ${k}` } : {}), ...headers }, body: JSON.stringify(body) })

  test('needs the hub\'s pairing', async () => {
    assert.equal((await call('/api/pc/state', {}, {}, '')).status, 401)
  })
  test('the PC state and a button work through the hub\'s own pairing', async () => {
    const st = await (await call('/api/pc/state')).json()
    assert.equal(st.pc.name, 'Test PC')
    assert.equal(st.pc.control, true)
    assert.deepEqual(st.phones.map((p) => [p.label, p.current]), [['Phone', true]], 'the hub\'s phones')
    const r = await (await call('/api/pc/do', { action: 'lock' })).json()
    assert.equal(r.message, 'did lock')
    assert.deepEqual(ran, [['lock', undefined]])
    assert.equal((await call('/api/pc/do', { action: 'format_c' })).status, 400, 'only the known buttons')
  })
  test('the clipboard takes more than the normal body limit, but not unlimited', async () => {
    const text = 'x'.repeat(2000)
    assert.equal((await call('/api/pc/clipboard', { text })).status, 200)
    assert.equal((await (await call('/api/pc/clipboard')).json()).text, text)
    const tooBig = await call('/api/pc/clipboard', { text: 'y'.repeat(20_000) }).then((r) => r.status, () => 'dropped')
    assert.notEqual(tooBig, 200, 'a body over 16 KB is refused')
  })
  test('the PC\'s own PIN (when set) still guards the controls, per phone', async () => {
    pin.set('4321')
    const locked = await call('/api/pc/state')
    assert.equal(locked.status, 401)
    assert.equal((await locked.json()).code, 'pin')
    assert.equal((await call('/api/pc/unlock', { pin: '0000' })).status === 200, false)
    const { token } = await (await call('/api/pc/unlock', { pin: '4321' })).json()
    assert.ok(token)
    assert.equal((await call('/api/pc/state', {}, { 'x-unlock': token })).status, 200)
    assert.equal((await call('/api/pc/state', {}, { 'x-unlock': 'bogus' })).status, 401)
  })
  test('without the PC module the route says so', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pcn-'))
    const auth = createAuth({ file: join(dir, 'p.json') })
    const k = auth.add('x').key
    const s = createHub({ config: normalizeConfig({ root: dir, allow: ['loopback'] }), auth })
    await new Promise((r) => s.listen(0, '127.0.0.1', r))
    const res = await fetch(`http://127.0.0.1:${s.address().port}/api/pc/state`, { method: 'POST', headers: { Authorization: `Bearer ${k}`, 'Content-Type': 'application/json' }, body: '{}' })
    assert.equal(res.status, 404)
    s.close()
  })
})
