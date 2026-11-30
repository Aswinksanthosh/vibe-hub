import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, describe, test } from 'node:test'
import { createAgent, createAgentServer } from '../admin/agent.mjs'
import { PIN_RE, hashPin, verifyPin } from '../admin/pin.mjs'
import { createShell } from '../src/shell.mjs'

const rec = hashPin('123456')

describe('pin', () => {
  test('hashes without keeping the PIN, and verifies only the right one', () => {
    assert.ok(!JSON.stringify(rec).includes('123456'))
    assert.equal(verifyPin('123456', rec), true)
    for (const bad of ['123457', '', '1234567', 'x'.repeat(100), null, undefined]) assert.equal(verifyPin(bad, rec), false)
    assert.equal(verifyPin('123456', null), false)
    assert.notEqual(hashPin('123456').hash, rec.hash, 'salted')
  })
  test('PIN rule: 6 to 12 digits', () => {
    for (const ok of ['123456', '123456789012']) assert.ok(PIN_RE.test(ok))
    for (const bad of ['12345', '1234567890123', '12ab56', '12 456', '']) assert.ok(!PIN_RE.test(bad))
  })
})

function make(extra = {}) {
  let t = 1_000_000
  const timers = []
  const logs = []
  const shell = createShell({ defaultDir: tmpdir() })
  const agent = createAgent({ readPin: () => rec, shell, now: () => t, log: (l) => logs.push(l), setTimer: (fn, ms) => { const x = { fn, ms, unref() {} }; timers.push(x); return x }, clearTimer: () => {}, ...extra })
  return { agent, shell, logs, timers, advance: (ms) => (t += ms) }
}

describe('agent', () => {
  test('is off until the right PIN, then gives a session token and a deadline', () => {
    const { agent, advance } = make()
    assert.equal(agent.status().armed, false)
    assert.equal(agent.allowed('anything'), false)
    const r = agent.arm('123456', 5)
    assert.equal(r.status, 200)
    assert.equal(agent.status().armed, true)
    assert.equal(r.until, 1_000_000 + 5 * 3_600_000)
    assert.equal(agent.allowed(r.token), true)
    assert.equal(agent.allowed('wrong'), false)
    assert.equal(agent.allowed(''), false)
    advance(5 * 3_600_000)
    assert.equal(agent.status().armed, false, 'the timer ended')
    assert.equal(agent.allowed(r.token), false)
  })
  test('only the listed durations are accepted', () => {
    const { agent } = make()
    for (const h of [0, 4, 7, 100, -1, 'abc', null]) assert.equal(agent.arm('123456', h).status, 400, String(h))
    for (const h of [1, 2, 3, 5, 6, 12, 24, 48]) assert.equal(agent.arm('123456', h).status, 200, String(h))
  })
  test('five wrong PINs lock it for 15 minutes, even for the right one', () => {
    const { agent, advance } = make()
    for (let i = 0; i < 4; i++) assert.equal(agent.arm('000000', 1).status, 401)
    assert.equal(agent.arm('000000', 1).status, 429)
    assert.equal(agent.arm('123456', 1).status, 429)
    advance(15 * 60_000 + 1)
    assert.equal(agent.arm('123456', 1).status, 200)
  })
  test('without a PIN set it says so and stays off', () => {
    const { agent } = make({ readPin: () => null })
    assert.match(agent.arm('123456', 1).error, /No admin PIN/)
    assert.equal(agent.status().pinSet, false)
  })
  test('turning off (or the timer) stops running commands; a new arm replaces the old token', async () => {
    const { agent, shell, logs } = make()
    const a = agent.arm('123456', 1)
    shell.start('sleep 30')
    assert.equal(shell.running(), 1)
    assert.equal(agent.disarm('nope'), false)
    assert.equal(agent.disarm(a.token), true)
    await new Promise((r) => setTimeout(r, 200))
    assert.equal(shell.running(), 0)
    assert.ok(logs.some((l) => /OFF/.test(l)))
    const b = agent.arm('123456', 1)
    const c = agent.arm('123456', 1)
    assert.equal(agent.allowed(b.token), false)
    assert.equal(agent.allowed(c.token), true)
  })
})

describe('agent http', () => {
  let server, port, token
  const post = (path, body, headers = {}) => fetch(`http://127.0.0.1:${port}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body ?? {}) })
  before(async () => {
    const { agent } = make({ now: Date.now, setTimer: setTimeout, clearTimer: clearTimeout })
    server = createAgentServer(agent)
    await new Promise((r) => server.listen(0, '127.0.0.1', r))
    port = server.address().port
  })
  after(() => server.close())

  test('JSON only: a plain web-page style request is refused', async () => {
    const res = await fetch(`http://127.0.0.1:${port}/status`, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: '{}' })
    assert.equal(res.status, 415)
    assert.equal((await fetch(`http://127.0.0.1:${port}/status`)).status, 415)
  })
  test('commands are refused while it is off, and with a wrong token', async () => {
    assert.equal((await post('/shell/start', { command: 'echo x' })).status, 403)
    assert.equal((await post('/shell/start', { token: 'nope', command: 'echo x' })).status, 403)
    assert.equal((await post('/shell/list', {})).status, 403)
  })
  test('arm, run a command, answer a prompt, read the output, turn off', async () => {
    assert.equal((await post('/arm', { pin: '000000', hours: 1 })).status, 401)
    const r = await (await post('/arm', { pin: '123456', hours: 1 })).json()
    token = r.token
    assert.ok(token.length > 30)
    const { id } = await (await post('/shell/start', { token, command: 'printf "ok? "; read a; echo "got $a"' })).json()
    await new Promise((res) => setTimeout(res, 200))
    assert.equal((await (await post('/shell/stdin', { token, id, text: 'y' })).json()).ok, true)
    let j
    for (let i = 0; i < 40; i++) {
      j = await (await post('/shell/job', { token, id, from: 0 })).json()
      if (j.status !== 'running') break
      await new Promise((res) => setTimeout(res, 50))
    }
    assert.match(j.text, /got y/)
    assert.equal((await post('/shell/start', { token, command: 'pwd', dir: '/definitely/not/here' })).status, 400)
    assert.equal((await post('/disarm', { token })).status, 200)
    assert.equal((await post('/shell/start', { token, command: 'echo x' })).status, 403)
  })
  test('a wrong Host header is refused', async () => {
    const http = await import('node:http')
    const status = await new Promise((resolve) => {
      const req = http.request({ host: '127.0.0.1', port, method: 'POST', path: '/status', headers: { Host: 'evil.example', 'Content-Type': 'application/json' } }, (res) => resolve(res.statusCode))
      req.end('{}')
    })
    assert.equal(status, 403)
  })
})
