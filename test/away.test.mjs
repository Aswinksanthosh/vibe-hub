import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, describe, test } from 'node:test'
import { createAuth } from '../src/auth.mjs'
import { GPU_OFF_TASK, GPU_ON_TASK, createAway, parseBattery, parseGpu, parseIndexes, parseOverlay } from '../src/away.mjs'
import { normalizeConfig } from '../src/config.mjs'
import { createHub } from '../src/server.mjs'

const NONE = '00000000-0000-0000-0000-000000000000'
const MIN = '961cc777-2547-4f9d-8174-7d86181b8a7a'
const OV = { OVERLAY_SCHEME_MIN: MIN, OVERLAY_SCHEME_NONE: NONE, OVERLAY_SCHEME_MAX: 'ded574b5-45a0-4f42-8737-46345c09c238' }
const hex = (n) => `0x${n.toString(16).padStart(8, '0')}`
const decode = (args) => Buffer.from(args[args.indexOf('-EncodedCommand') + 1], 'base64').toString('utf16le')

/** A pretend Windows laptop. */
function fakeWin({ gpuOn = true, others = 1, tasks = [GPU_OFF_TASK, GPU_ON_TASK], refusePowercfg = false, lidAliasFails = false, lidUnreadable = false } = {}) {
  const GUIDS = { '5ca83367-6e45-459f-a27b-476b1d01c936': 'LIDACTION', '29f6c1db-86da-48c5-9fdb-f2b67b1f44da': 'STANDBYIDLE', '3c0bc021-c8a8-4e07-a973-6b14cbcb2b7e': 'VIDEOIDLE' }
  const nameOf = (x) => GUIDS[x] ?? x
  const v = { LIDACTION: { ac: 1, dc: 1 }, STANDBYIDLE: { ac: 900, dc: 600 }, VIDEOIDLE: { ac: 300, dc: 180 } }
  const w = { v, overlay: NONE, gpuOn, calls: [], activeCalls: 0 }
  w.run = async (file, args) => {
    w.calls.push([file, ...args].join(' '))
    if (file === 'powercfg.exe') {
      if (refusePowercfg && args[0] !== '/query') return { ok: false, out: '', err: 'Access is denied.' }
      if (args[0] === '/query') {
        const name = nameOf(args[3])
        if (name === 'LIDACTION' && (lidUnreadable || (lidAliasFails && args[3] === 'LIDACTION'))) return { ok: false, out: '', err: 'The power scheme, subgroup or setting specified does not exist.' }
        const k = v[name]
        return { ok: Boolean(k), out: `Power Setting GUID: x\n  Current AC Power Setting Index: ${hex(k.ac)}\n  Current DC Power Setting Index: ${hex(k.dc)}`, err: '' }
      }
      if (args[0] === '/setacvalueindex' || args[0] === '/setdcvalueindex') {
        v[nameOf(args[3])][args[0] === '/setacvalueindex' ? 'ac' : 'dc'] = Number(args[4])
        return { ok: true, out: '', err: '' }
      }
      if (args[0] === '/overlaysetactive') {
        w.overlay = OV[args[1]]
        return { ok: Boolean(w.overlay), out: '', err: '' }
      }
      if (args[0] === '/setactive') {
        w.activeCalls++
        return { ok: true, out: '', err: '' }
      }
    }
    if (file === 'reg.exe') return { ok: true, out: `    ActiveOverlayAcPowerScheme    REG_SZ    ${w.overlay}`, err: '' }
    if (file === 'powershell.exe') {
      const s = decode(args)
      if (s.includes('Get-PnpDevice')) return { ok: true, out: `GPU\tNVIDIA GeForce RTX 4060 Laptop GPU\t${w.gpuOn ? 'OK' : 'Error'}\n${others ? 'GPU\tAMD Radeon(TM) Graphics\tOK' : ''}`, err: '' }
      if (s.includes('Win32_Battery')) return { ok: true, out: 'BAT\t80\t2', err: '' }
    }
    if (file === 'schtasks.exe') {
      if (args[0] === '/query') return { ok: tasks.includes(args[2]), out: '', err: '' }
      if (args[0] === '/run') {
        w.gpuOn = args[2] === GPU_ON_TASK
        return { ok: true, out: '', err: '' }
      }
    }
    return { ok: false, out: '', err: `unexpected ${file}` }
  }
  return w
}

function make(opts = {}, fakeOpts = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'away-'))
  const statePath = join(dir, 'away.json')
  const w = fakeWin(fakeOpts)
  let t = 5_000_000
  const timers = []
  const away = createAway({ run: w.run, platform: 'win32', statePath, now: () => t, setTimer: (fn, ms) => { const x = { fn, ms, unref() {} }; timers.push(x); return x }, clearTimer: () => {}, sleep: async () => {}, ...opts })
  return { away, w, statePath, timers, advance: (ms) => (t += ms), state: () => JSON.parse(readFileSync(statePath, 'utf8')) }
}

describe('parsers', () => {
  test('powercfg indexes, overlay, gpu, battery', () => {
    assert.deepEqual(parseIndexes('  Current AC Power Setting Index: 0x00000384\n  Current DC Power Setting Index: 0x000000b4'), { ac: 900, dc: 180 })
    assert.equal(parseIndexes('nothing'), null)
    assert.equal(parseOverlay(`ActiveOverlayAcPowerScheme REG_SZ ${MIN}`), 'OVERLAY_SCHEME_MIN')
    assert.equal(parseOverlay(`x ${NONE}`), 'OVERLAY_SCHEME_NONE')
    assert.equal(parseOverlay('x'), null)
    assert.deepEqual(parseGpu('GPU\tNVIDIA GeForce RTX 4060\tOK\nGPU\tAMD Radeon\tOK'), { present: true, on: true, others: 1 })
    assert.deepEqual(parseGpu('GPU\tNVIDIA GeForce RTX 4060\tError'), { present: true, on: false, others: 0 })
    assert.deepEqual(parseGpu(''), { present: false, on: null, others: 0 })
    assert.deepEqual(parseBattery('BAT\t55\t1'), { percent: 55, pluggedIn: false })
    assert.deepEqual(parseBattery('BAT\t100\t2'), { percent: 100, pluggedIn: true })
    assert.equal(parseBattery(''), null)
  })
})

describe('away mode', () => {
  test('turning it on changes everything and remembers the old values', async () => {
    const { away, w, state } = make()
    const r = await away.start(6, 2)
    assert.ok(r.steps.every((s) => s.ok), JSON.stringify(r.steps))
    assert.deepEqual(w.v.LIDACTION, { ac: 0, dc: 0 })
    assert.deepEqual(w.v.STANDBYIDLE, { ac: 0, dc: 0 })
    assert.deepEqual(w.v.VIDEOIDLE, { ac: 120, dc: 120 })
    assert.equal(w.overlay, MIN)
    assert.equal(w.gpuOn, true, 'the NVIDIA card is left on by default')
    assert.ok(!w.calls.some((c) => c.includes('RemotePc-GPU')), 'RemotePc\'s tasks are not even started')
    assert.ok(r.steps.some((x) => /left as it is/.test(x.label)))
    assert.ok(w.activeCalls >= 1, 'applied with /setactive')
    const s = state()
    assert.equal(s.active, true)
    assert.equal(s.until, 5_000_000 + 6 * 3_600_000)
    assert.deepEqual(s.previous.lid, { ac: 1, dc: 1 })
    assert.deepEqual(s.previous.sleep, { ac: 900, dc: 600 })
    assert.equal(s.previous.overlay, 'OVERLAY_SCHEME_NONE')
    assert.equal(s.previous.gpu.on, true)
    assert.equal(s.touchedGpu, false)
  })
  test('with the NVIDIA box ticked the card goes off, and comes back on at the end', async () => {
    const { away, w, state } = make()
    const r = await away.start(2, 2, true)
    assert.ok(r.steps.every((s) => s.ok), JSON.stringify(r.steps))
    assert.equal(w.gpuOn, false)
    assert.equal(state().touchedGpu, true)
    await away.stop()
    assert.equal(w.gpuOn, true)
  })
  test('a card that was left on is not switched by going home (it was never touched)', async () => {
    const { away, w } = make()
    await away.start(2, 2)
    w.gpuOn = false // the owner turned it off by hand meanwhile
    await away.stop()
    assert.equal(w.gpuOn, false, 'going home does not switch it back on')
  })
  test('back home puts every value back exactly', async () => {
    const { away, w, state } = make()
    await away.start(3, 5)
    const r = await away.stop()
    assert.ok(r.steps.every((s) => s.ok), JSON.stringify(r.steps))
    assert.deepEqual(w.v, { LIDACTION: { ac: 1, dc: 1 }, STANDBYIDLE: { ac: 900, dc: 600 }, VIDEOIDLE: { ac: 300, dc: 180 } })
    assert.equal(w.overlay, NONE)
    assert.equal(w.gpuOn, true)
    assert.equal(state().active, false)
    assert.equal((await away.stop()).message, 'Away mode was not on.')
  })
  test('tapping on again keeps the ORIGINAL values to return to, and restarts the timer', async () => {
    const { away, w, state, advance } = make()
    await away.start(1, 2)
    advance(1000)
    const r = await away.start(5, 3)
    assert.equal(r.until, 5_001_000 + 5 * 3_600_000)
    assert.deepEqual(state().previous.lid, { ac: 1, dc: 1 }, 'not the away values')
    await away.stop()
    assert.deepEqual(w.v.LIDACTION, { ac: 1, dc: 1 })
    assert.equal(w.gpuOn, true)
  })
  test('the timer ends it by itself', async () => {
    const { away, w, timers } = make()
    await away.start(2, 2)
    const t = timers.at(-1)
    assert.equal(t.ms, 2 * 3_600_000)
    await t.fn()
    await new Promise((r) => setTimeout(r, 20))
    assert.deepEqual(w.v.LIDACTION, { ac: 1, dc: 1 })
    assert.equal(w.gpuOn, true)
  })
  test('if the hub or laptop was off when the timer ran out, the next start restores everything', async () => {
    const m = make()
    await m.away.start(1, 2)
    m.advance(2 * 3_600_000) // two hours pass while "off"
    const fresh = createAway({ run: m.w.run, platform: 'win32', statePath: m.statePath, now: () => 5_000_000 + 2 * 3_600_000, setTimer: () => ({ unref() {} }), clearTimer: () => {}, sleep: async () => {} })
    await fresh.resume()
    assert.deepEqual(m.w.v.LIDACTION, { ac: 1, dc: 1 })
    assert.equal(m.w.gpuOn, true)
    assert.equal(m.state().active, false)
    assert.match(m.state().why, /timer ended while/)
  })
  test('if there is still time left at the next start, it keeps going and re-arms the timer', async () => {
    const m = make()
    await m.away.start(5, 2)
    const timers = []
    const fresh = createAway({ run: m.w.run, platform: 'win32', statePath: m.statePath, now: () => 5_000_000 + 3_600_000, setTimer: (fn, ms) => { timers.push(ms); return { unref() {} } }, clearTimer: () => {}, sleep: async () => {} })
    await fresh.resume()
    assert.deepEqual(m.w.v.LIDACTION, { ac: 0, dc: 0 }, 'still away')
    assert.deepEqual(timers, [4 * 3_600_000])
  })
  test('without RemotePc\'s admin tasks the NVIDIA step says what to do, and the rest still works', async () => {
    const { away, w } = make({}, { tasks: [] })
    const r = await away.start(1, 2, true)
    const g = r.steps.find((s) => /NVIDIA/.test(s.label))
    assert.equal(g.ok, false)
    assert.match(g.message, /Admin-Setup/)
    assert.deepEqual(w.v.LIDACTION, { ac: 0, dc: 0 })
    const back = await away.stop()
    assert.ok(back.steps.filter((s) => !s.ok).length === 0 || back.steps.every((s) => s.label !== 'Lid action restored' || s.ok))
  })
  test('with no other graphics adapter it refuses to turn NVIDIA off', async () => {
    const { away, w } = make({}, { others: 0 })
    const r = await away.start(1, 2, true)
    assert.match(r.steps.find((s) => /NVIDIA/.test(s.label)).message, /no other graphics/)
    assert.equal(w.gpuOn, true)
  })
  test('a card that was already off stays off after going home', async () => {
    const { away, w } = make({}, { gpuOn: false })
    await away.start(1, 2, true)
    await away.stop()
    assert.equal(w.gpuOn, false)
    assert.ok(!w.calls.some((c) => c.includes(GPU_ON_TASK)))
  })
  test('a refused powercfg is reported, not hidden', async () => {
    const { away } = make({}, { refusePowercfg: true })
    const r = await away.start(1, 2)
    assert.ok(r.steps.some((s) => !s.ok && /denied/i.test(s.message)))
  })
  test('only listed durations and screen times; only on Windows', async () => {
    const { away } = make()
    for (const h of [0, 4, 7, 100, 'x']) assert.ok((await away.start(h, 2)).error, String(h))
    for (const sm of [0, 4, 60, 'x']) assert.ok((await away.start(1, sm)).error, String(sm))
    const lin = createAway({ run: async () => ({ ok: false }), platform: 'linux', statePath: join(tmpdir(), 'x.json') })
    assert.match((await lin.start(1, 2)).error, /Windows/)
    assert.deepEqual(await lin.status(), { supported: false })
  })
  test('status shows the current settings and whether away mode is on', async () => {
    const { away } = make()
    let s = await away.status()
    assert.equal(s.active, false)
    assert.deepEqual(s.current, { lid: 'puts it to sleep', lidWhy: '', sleepMinutes: 15, screenMinutes: 5, overlay: 'Balanced', gpu: 'on', battery: { percent: 80, pluggedIn: true } })
    await away.start(1, 2)
    s = await away.status()
    assert.equal(s.active, true)
    assert.equal(s.current.lid, 'does nothing')
    assert.equal(s.current.sleepMinutes, 0)
    assert.equal(s.current.gpu, 'on')
  })
  test('the separate NVIDIA button turns the card off and on by hand, and says when it is not set up', async () => {
    const { away, w } = make()
    const off = await away.setGpu(false)
    assert.deepEqual([off.ok, off.gpu, w.gpuOn], [true, 'off', false])
    const on = await away.setGpu(true)
    assert.deepEqual([on.ok, on.gpu, w.gpuOn], [true, 'on', true])
    assert.equal((await away.setGpu(true)).message, 'Already on.')
    const none = make({}, { tasks: [] })
    const r = await none.away.setGpu(false)
    assert.equal(r.ok, false)
    assert.match(r.message, /Admin-Setup/)
    assert.equal((await createAway({ run: async () => ({ ok: false }), platform: 'linux', statePath: join(tmpdir(), 'y.json') }).setGpu(true)).error.includes('Windows'), true)
  })
  test('if the lid setting cannot be read by its name it is read by its number, and used the same way to set it', async () => {
    const { away, w } = make({}, { lidAliasFails: true })
    assert.equal((await away.status()).current.lid, 'puts it to sleep')
    const r = await away.start(1, 2)
    assert.ok(r.steps.every((s) => s.ok), JSON.stringify(r.steps))
    assert.deepEqual(w.v.LIDACTION, { ac: 0, dc: 0 })
    assert.ok(w.calls.some((c) => c.includes('/setacvalueindex SCHEME_CURRENT 4f971e89')), 'used the number form')
    await away.stop()
    assert.deepEqual(w.v.LIDACTION, { ac: 1, dc: 1 })
  })
  test('a setting that cannot be read at all is shown with the reason (not a bare ?) and is never changed', async () => {
    const { away, w } = make({}, { lidUnreadable: true })
    const s = await away.status()
    assert.equal(s.current.lid, null)
    assert.match(s.current.lidWhy, /does not exist/)
    const r = await away.start(1, 2)
    const lid = r.steps.find((x) => /lid/i.test(x.label))
    assert.equal(lid.ok, false)
    assert.match(lid.message, /Skipped.*put back safely.*does not exist/)
    assert.deepEqual(w.v.LIDACTION, { ac: 1, dc: 1 }, 'left exactly as it was')
    assert.deepEqual(w.v.STANDBYIDLE, { ac: 0, dc: 0 }, 'the readable ones still work')
    await away.stop()
    assert.deepEqual(w.v.LIDACTION, { ac: 1, dc: 1 })
    assert.deepEqual(w.v.STANDBYIDLE, { ac: 900, dc: 600 })
  })
})

describe('away api', () => {
  let server, port, key, w
  before(async () => {
    const base = mkdtempSync(join(tmpdir(), 'awayapi-'))
    mkdirSync(join(base, 'GitHub'))
    const auth = createAuth({ file: join(base, 'p.json') })
    key = auth.add('t').key
    w = fakeWin()
    const away = createAway({ run: w.run, platform: 'win32', statePath: join(base, 'away.json'), sleep: async () => {} })
    server = createHub({ config: normalizeConfig({ root: join(base, 'GitHub'), allow: ['loopback'] }), auth, away })
    await new Promise((r) => server.listen(0, '127.0.0.1', r))
    port = server.address().port
  })
  after(() => server.close())
  const call = (path, body, k = key) => fetch(`http://127.0.0.1:${port}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(k ? { Authorization: `Bearer ${k}` } : {}) }, body: JSON.stringify(body ?? {}) })

  test('needs a paired phone', async () => {
    for (const p of ['/api/away/state', '/api/away/start', '/api/away/stop']) assert.equal((await call(p, {}, '')).status, 401, p)
  })
  test('start, state, stop', async () => {
    assert.equal((await call('/api/away/start', { hours: 3, screen: 99 })).status, 400)
    const r = await (await call('/api/away/start', { hours: 3, screen: 2 })).json()
    assert.ok(r.until > Date.now())
    assert.equal((await (await call('/api/away/state')).json()).active, true)
    assert.equal(w.gpuOn, true, 'default: the card stays on')
    await call('/api/away/start', { hours: 3, screen: 2, gpuOff: true })
    assert.equal(w.gpuOn, false, 'the box was ticked')
    const b = await (await call('/api/away/stop')).json()
    assert.ok(b.steps.length > 0)
    assert.equal((await (await call('/api/away/state')).json()).active, false)
    assert.equal(w.gpuOn, true)
  })
  test('the NVIDIA button route', async () => {
    assert.equal((await call('/api/away/gpu', { on: false }, '')).status, 401)
    const off = await (await call('/api/away/gpu', { on: false })).json()
    assert.deepEqual([off.ok, off.gpu, w.gpuOn], [true, 'off', false])
    const on = await (await call('/api/away/gpu', { on: true })).json()
    assert.deepEqual([on.ok, on.gpu, w.gpuOn], [true, 'on', true])
  })
})
