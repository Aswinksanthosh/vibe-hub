import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, describe, test } from 'node:test'
import { createAuth } from '../src/auth.mjs'
import { normalizeConfig } from '../src/config.mjs'
import { createHub } from '../src/server.mjs'
import { SERVICES, TAILSCALE_TASK, createServices, psEncoded, restartScript } from '../src/services.mjs'

const decode = (args) => Buffer.from(args[args.indexOf('-EncodedCommand') + 1], 'base64').toString('utf16le')

/** A pretend Windows: `installed` task names, `up` ports; PowerShell restarts "start" the program. */
function fake({ installed = ['RemortStartPc', 'RemoteTv', 'VibeHub'], up = [8791, 8793, 8800], tailscale = true } = {}) {
  const calls = []
  const upSet = new Set(up)
  return {
    calls,
    run: async (file, args) => {
      calls.push([file, ...args])
      if (file === 'schtasks.exe' && args[0] === '/query') return { ok: installed.includes(args[2]), out: '', err: '' }
      if (file === 'schtasks.exe' && args[0] === '/run') return { ok: args[2] === TAILSCALE_TASK && tailscale, out: '', err: '' }
      if (file === 'sc.exe') return { ok: tailscale, out: 'STATE : 4  RUNNING', err: '' }
      if (file === 'powershell.exe') {
        const s = decode(args)
        for (const svc of SERVICES) if (svc.task && s.includes(`'${svc.task}'`)) upSet.add(svc.port)
        return { ok: true, out: '', err: '' }
      }
      return { ok: false, out: '', err: 'unexpected' }
    },
    probe: async (port) => upSet.has(port),
    stop: (port) => upSet.delete(port),
  }
}

describe('restart script', () => {
  test('stops the task, ends the leftover program, starts the task again', () => {
    const s = restartScript(SERVICES[1])
    assert.match(s, /Stop-ScheduledTask -TaskName 'RemoteTv'/)
    assert.match(s, /CommandLine -match 'remotetv\\.mjs'/)
    assert.ok(s.indexOf('Stop-ScheduledTask') < s.indexOf('Stop-Process') && s.indexOf('Stop-Process') < s.indexOf('Start-ScheduledTask'))
  })
  test('refuses unsafe names', () => {
    assert.throws(() => restartScript({ task: "x'; calc; '", match: 'a' }))
    assert.throws(() => restartScript({ task: 'ok', match: '$(calc)' }))
  })
  test('is sent encoded, not as a command line', () => {
    const args = psEncoded('Write-Output 1')
    assert.ok(args.includes('-EncodedCommand'))
    assert.equal(decode(args), 'Write-Output 1')
  })
})

describe('services', () => {
  test('state shows running / stopped / not installed', async () => {
    const f = fake({ installed: ['RemortStartPc', 'VibeHub'], up: [8800] })
    const st = await createServices({ ...f, platform: 'win32' }).state()
    const by = Object.fromEntries(st.services.map((s) => [s.id, s]))
    assert.equal(by.remotepc.installed, true)
    assert.equal(by.remotepc.running, false)
    assert.equal(by.remotetv.installed, false)
    assert.equal(by.hub.running, true)
    assert.equal(by.tailscale.running, true)
  })
  test('not Windows: nothing to restart', async () => {
    const sv = createServices({ ...fake(), platform: 'linux' })
    assert.deepEqual(await sv.state(), { supported: false, services: [] })
    assert.equal((await sv.restartMany(['remotepc'])).results[0].ok, false)
  })
  test('restarts a program and checks it answers again', async () => {
    const f = fake({ up: [] })
    const r = await createServices({ ...f, platform: 'win32', sleep: async () => {} }).restartMany(['remotepc'])
    assert.equal(r.results[0].ok, true)
    assert.ok(f.calls.some((c) => c[0] === 'powershell.exe'))
  })
  test('says so when it does not come back, or is not installed', async () => {
    const f = fake({ up: [] })
    f.run = ((orig) => async (file, args) => (file === 'powershell.exe' ? { ok: true, out: '', err: '' } : orig(file, args)))(f.run)
    const sv = createServices({ ...f, platform: 'win32', sleep: async () => {} })
    assert.match((await sv.restartMany(['remotepc'])).results[0].message, /not answering/)
    const g = createServices({ ...fake({ installed: [] }), platform: 'win32' })
    assert.match((await g.restartMany(['remotetv'])).results[0].message, /not installed/)
  })
  test('unknown ids are refused; Tailscale needs the admin task', async () => {
    const sv = createServices({ ...fake({ tailscale: false }), platform: 'win32' })
    assert.equal((await sv.restartMany(['../x'])).results[0].ok, false)
    assert.match((await sv.restartMany(['tailscale'])).results[0].message, /Install\.cmd/)
    const ok = await createServices({ ...fake(), platform: 'win32' }).restartMany(['tailscale'])
    assert.equal(ok.results[0].ok, true)
  })
  test('the hub restarts itself last, and only once the answer is out', async () => {
    const exits = []
    const sv = createServices({ ...fake({ up: [] }), platform: 'win32', sleep: async () => {}, exit: (c) => exits.push(c) })
    const r = await sv.restartMany(['remotepc', 'remotetv', 'hub'])
    assert.deepEqual(r.results.map((x) => x.id), ['remotepc', 'remotetv', 'hub'])
    assert.equal(r.selfRestart, true)
    assert.deepEqual(exits, [])
    sv.restartSelf()
    await new Promise((res) => setTimeout(res, 700))
    assert.deepEqual(exits, [75])
  })
  test('a port override is used', async () => {
    const f = fake({ up: [9999] })
    const st = await createServices({ ...f, platform: 'win32', ports: { remotepc: 9999 } }).state()
    assert.equal(st.services.find((s) => s.id === 'remotepc').running, true)
  })
})

describe('services api', () => {
  let server, port, key, exits
  before(async () => {
    const base = mkdtempSync(join(tmpdir(), 'svc-'))
    const auth = createAuth({ file: join(base, 'phones.json') })
    key = auth.add('t').key
    exits = []
    const services = createServices({ ...fake({ up: [] }), platform: 'win32', sleep: async () => {}, exit: (c) => exits.push(c) })
    server = createHub({ config: normalizeConfig({ root: base, allow: ['loopback'] }), auth, services })
    await new Promise((r) => server.listen(0, '127.0.0.1', r))
    port = server.address().port
  })
  after(() => server.close())
  const call = (path, body, k = key) => fetch(`http://127.0.0.1:${port}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(k ? { Authorization: `Bearer ${k}` } : {}) }, body: JSON.stringify(body ?? {}) })

  test('needs a paired phone', async () => assert.equal((await call('/api/services/state', {}, '')).status, 401))
  test('state and a single restart', async () => {
    assert.equal((await (await call('/api/services/state')).json()).supported, true)
    const r = await (await call('/api/services/restart', { id: 'remotetv' })).json()
    assert.equal(r.results[0].ok, true)
  })
  test('restart apps restarts the hub last and then exits for the launcher', async () => {
    const r = await (await call('/api/services/restart-apps')).json()
    assert.deepEqual(r.results.map((x) => x.id), ['remotepc', 'remotetv', 'hub'])
    await new Promise((res) => setTimeout(res, 700))
    assert.deepEqual(exits, [75])
  })
  test('a bad id is reported, not run', async () => {
    const r = await (await call('/api/services/restart', { id: 'rm -rf' })).json()
    assert.equal(r.results[0].ok, false)
  })
})
