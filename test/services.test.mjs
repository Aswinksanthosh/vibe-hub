import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, describe, test } from 'node:test'
import { createAuth } from '../src/auth.mjs'
import { normalizeConfig } from '../src/config.mjs'
import { createHub } from '../src/server.mjs'
import { SERVICES, createServices, psEncoded, restartScript } from '../src/services.mjs'

const decode = (args) => Buffer.from(args[args.indexOf('-EncodedCommand') + 1], 'base64').toString('utf16le')

/** A pretend Windows: `installed` task names, `up` ports; PowerShell restarts "start" the program. */
function fake({ installed = ['RemoteTv', 'VibeEdit', 'VibeHub'], up = [8793, 8802, 8800] } = {}) {
  const calls = []
  const upSet = new Set(up)
  return {
    calls,
    run: async (file, args) => {
      calls.push([file, ...args])
      if (file === 'schtasks.exe' && args[0] === '/query') return { ok: installed.includes(args[2]), out: '', err: '' }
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
    const s = restartScript(SERVICES[0])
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
    const f = fake({ installed: ['RemoteTv', 'VibeHub'], up: [8800] })
    const st = await createServices({ ...f, platform: 'win32' }).state()
    const by = Object.fromEntries(st.services.map((s) => [s.id, s]))
    assert.equal(by.remotetv.installed, true)
    assert.equal(by.remotetv.running, false)
    assert.equal(by.vibeedit.installed, false)
    assert.equal(by.hub.running, true)
    assert.equal(by.tailscale, undefined)
  })
  test('not Windows: nothing to restart', async () => {
    const sv = createServices({ ...fake(), platform: 'linux' })
    assert.deepEqual(await sv.state(), { supported: false, services: [], startup: { remotetv: null, vibeedit: null } })
    assert.equal((await sv.restartMany(['remotetv'])).results[0].ok, false)
  })
  test('start-at-login switches: read from the tasks, set with Enable/Disable, never for the hub', async () => {
    const calls = []
    let fail = ''
    const run = async (file, args) => {
      const s = decode(args)
      calls.push(s)
      if (/Get-ScheduledTask/.test(s)) return { ok: true, out: 'RemoteTv=False\r\nVibeEdit=True\r\nVibeHub=True', err: '' }
      return fail ? { ok: false, out: '', err: fail } : { ok: true, out: '', err: '' }
    }
    const sv = createServices({ run, probe: async () => true, platform: 'win32' })
    assert.deepEqual((await sv.state()).startup, { remotetv: false, vibeedit: true }, 'the hub is not in the list')
    assert.equal(calls.find((c) => /Get-ScheduledTask/.test(c)).includes('VibeHub'), false)
    const off = await sv.setStartup('remotetv', false)
    assert.equal(off.ok, true)
    assert.match(calls.at(-1), /Disable-ScheduledTask -TaskName 'RemoteTv'/)
    assert.match((await sv.setStartup('vibeedit', true)).message, /will start/)
    assert.match(calls.at(-1), /Enable-ScheduledTask -TaskName 'VibeEdit'/)
    assert.equal((await sv.setStartup('hub', false)).ok, false, 'the hub is always on')
    assert.equal((await sv.setStartup('../x', false)).ok, false)
    fail = 'Access is denied.'
    assert.match((await sv.setStartup('remotetv', false)).message, /administrator/)
  })
  test('restarts a program and checks it answers again', async () => {
    const f = fake({ up: [] })
    const r = await createServices({ ...f, platform: 'win32', sleep: async () => {} }).restartMany(['remotetv'])
    assert.equal(r.results[0].ok, true)
    assert.ok(f.calls.some((c) => c[0] === 'powershell.exe'))
  })
  test('says so when it does not come back, or is not installed', async () => {
    const f = fake({ up: [] })
    f.run = ((orig) => async (file, args) => (file === 'powershell.exe' ? { ok: true, out: '', err: '' } : orig(file, args)))(f.run)
    const sv = createServices({ ...f, platform: 'win32', sleep: async () => {} })
    assert.match((await sv.restartMany(['remotetv'])).results[0].message, /not answering/)
    const g = createServices({ ...fake({ installed: [] }), platform: 'win32' })
    assert.match((await g.restartMany(['remotetv'])).results[0].message, /not installed/)
  })
  test('unknown ids are refused, and Tailscale is not something it can touch', async () => {
    const f = fake()
    const sv = createServices({ ...f, platform: 'win32' })
    for (const id of ['../x', 'tailscale']) assert.equal((await sv.restartMany([id])).results[0].ok, false, id)
    assert.ok(!f.calls.some((c) => /tailscale/i.test(c.join(' '))))
  })
  test('the hub restarts itself last, and only once the answer is out', async () => {
    const exits = []
    const sv = createServices({ ...fake({ up: [] }), platform: 'win32', sleep: async () => {}, exit: (c) => exits.push(c) })
    const r = await sv.restartMany(['remotetv', 'vibeedit', 'hub'])
    assert.deepEqual(r.results.map((x) => x.id), ['remotetv', 'vibeedit', 'hub'])
    assert.equal(r.selfRestart, true)
    assert.deepEqual(exits, [])
    sv.restartSelf()
    await new Promise((res) => setTimeout(res, 700))
    assert.deepEqual(exits, [75])
  })
  test('a port override is used', async () => {
    const f = fake({ up: [9999] })
    const st = await createServices({ ...f, platform: 'win32', ports: { remotetv: 9999 } }).state()
    assert.equal(st.services.find((s) => s.id === 'remotetv').running, true)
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
  test('restart selected restarts only the ticked apps, in the fixed order; nothing ticked is refused', async () => {
    const r = await (await call('/api/services/restart-selected', { ids: ['vibeedit', 'remotetv', 'rm -rf'] })).json()
    assert.deepEqual(r.results.map((x) => x.id), ['remotetv', 'vibeedit'], 'unknown ids are dropped, the order is fixed, the hub was not ticked')
    assert.deepEqual(exits, [], 'the hub did not restart')
    assert.equal((await call('/api/services/restart-selected', { ids: [] })).status, 400)
    assert.equal((await call('/api/services/restart-selected', { ids: 'hub' })).status, 400)
  })
  test('restart apps restarts the hub last and then exits for the launcher', async () => {
    const r = await (await call('/api/services/restart-apps')).json()
    assert.deepEqual(r.results.map((x) => x.id), ['remotetv', 'vibeedit', 'hub'])
    await new Promise((res) => setTimeout(res, 700))
    assert.deepEqual(exits, [75])
  })
  test('a bad id is reported, not run', async () => {
    const r = await (await call('/api/services/restart', { id: 'rm -rf' })).json()
    assert.equal(r.results[0].ok, false)
  })
})

describe('availability with a pretend Windows', () => {
  test('a program that is not installed is reported as off, with its name in the reason', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'avl-'))
    const auth = createAuth({ file: join(dir, 'p.json') })
    const k = auth.add('x').key
    const sv = createServices({ ...fake({ installed: ['VibeHub'], up: [8800] }), platform: 'win32' })
    const s = createHub({ config: normalizeConfig({ root: dir, allow: ['loopback'], console: false }), auth, services: sv, away: {} })
    await new Promise((r) => s.listen(0, '127.0.0.1', r))
    const { items } = await (await fetch(`http://127.0.0.1:${s.address().port}/api/availability`, { method: 'POST', headers: { Authorization: `Bearer ${k}`, 'Content-Type': 'application/json' }, body: '{}' })).json()
    assert.deepEqual([items.edit.ok, items.tv.ok, items.away.ok, items.services.ok, items.console.ok], [false, false, true, true, false])
    assert.match(items.edit.reason, /Vibe Edit is not installed/)
    assert.match(items.console.reason, /switched off/)
    s.close()
  })
  test('on a laptop without Windows, the Windows-only parts are off', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'avl2-'))
    const auth = createAuth({ file: join(dir, 'p.json') })
    const k = auth.add('x').key
    const sv = createServices({ ...fake(), platform: 'linux' })
    const s = createHub({ config: normalizeConfig({ root: dir, allow: ['loopback'] }), auth, services: sv, away: {} })
    await new Promise((r) => s.listen(0, '127.0.0.1', r))
    const { items } = await (await fetch(`http://127.0.0.1:${s.address().port}/api/availability`, { method: 'POST', headers: { Authorization: `Bearer ${k}`, 'Content-Type': 'application/json' }, body: '{}' })).json()
    assert.deepEqual([items.away.ok, items.services.ok], [false, false])
    s.close()
  })
})
