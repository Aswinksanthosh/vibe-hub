import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createAuth } from '../src/auth.mjs'
import { normalizeConfig } from '../src/config.mjs'
import { createGameMode } from '../src/gamemode.mjs'
import { createHub } from '../src/server.mjs'

// a pretend systemctl. Conflicts= is imitated: starting one of sddm / the desktop stops the other.
// deny: changes fail like a missing polkit rule. hasDesk: the desktop unit is installed. deskDies: it starts but does not stay up.
function fake({ sddm = true, deny = false, hasSddm = true, hasDesk = true, deskDies = false, gs = false, plasma = false } = {}) {
  const calls = []
  const st = { sddm, desk: false }
  const run = async (file, args) => {
    calls.push([file, ...args])
    if (file === 'pgrep') return { ok: args.at(-1) === 'gamescope' ? gs : plasma, out: '' }
    if (args[0] === '--version') return { ok: true, out: 'systemd 256' }
    const unit = args.at(-1)
    if (args[0] === 'cat') return { ok: unit === 'sddm.service' ? hasSddm : hasDesk, out: '', err: '' }
    if (args[0] === 'is-active') {
      const on = unit === 'sddm.service' ? st.sddm : st.desk
      return { ok: on, out: on ? 'active' : 'inactive' }
    }
    if (deny) return { ok: false, out: '', err: 'Failed to stop sddm.service: Interactive authentication required.' }
    const verb = args[1]
    if (unit === 'sddm.service') {
      st.sddm = verb === 'start'
      if (verb === 'start') st.desk = false
    } else {
      st.desk = verb === 'start' && !deskDies
      if (verb === 'start') st.sddm = false
    }
    return { ok: true, out: '' }
  }
  return { run, calls, st }
}
const make = (opts = {}) => {
  const f = fake(opts)
  const clock = { t: 1_000_000 }
  const store = { on: opts.auto === true }
  const g = createGameMode({ run: f.run, platform: 'linux', sleep: async () => {}, now: () => clock.t, autoOn: () => store.on, saveAuto: (on) => (store.on = on) })
  return { ...f, g, clock, store }
}

test('only runs on Linux with an sddm login screen', async () => {
  assert.equal((await createGameMode({ run: fake().run, platform: 'win32' }).status()).supported, false)
  assert.equal((await make({ hasSddm: false }).g.status()).supported, false)
})

test('stop and start use the two fixed commands and report the new state', async () => {
  const { g, calls } = make({ sddm: true })
  assert.equal((await g.stop()).active, false)
  assert.deepEqual(calls.find((c) => c[2] === 'stop'), ['systemctl', '--no-ask-password', 'stop', 'sddm.service'])
  assert.equal((await g.start()).active, true)
  assert.deepEqual(calls.find((c) => c[2] === 'start'), ['systemctl', '--no-ask-password', 'start', 'sddm.service'])
})

test('doing it twice changes nothing the second time', async () => {
  const { g, calls } = make({ sddm: false })
  assert.match((await g.stop()).message, /already stopped/)
  assert.ok(!calls.some((c) => c[2] === 'stop'))
})

test('a missing polkit rule is explained in plain words', async () => {
  const r = await make({ deny: true }).g.stop()
  assert.match(r.error, /allow-gaming-switch\.sh/)
})

test('laptop: one tap starts the desktop unit (which replaces Gaming Mode)', async () => {
  const { g, calls, st } = make({ sddm: true })
  const r = await g.laptop()
  assert.equal(r.desktop.active, true)
  assert.equal(r.active, false)
  assert.equal(st.sddm, false)
  assert.deepEqual(calls.find((c) => c[2] === 'start'), ['systemctl', '--no-ask-password', 'start', 'vibehub-desktop.service'])
})

test('laptop: when the desktop does not stay up, Gaming Mode is started again', async () => {
  const { g, st, calls } = make({ sddm: true, deskDies: true })
  const r = await g.laptop()
  assert.match(r.error, /Gaming Mode was started again/)
  assert.equal(st.sddm, true)
  assert.ok(calls.some((c) => c[2] === 'start' && c[3] === 'sddm.service'))
})

test('laptop: says what to do when the desktop unit is not installed, and starts nothing', async () => {
  const { g, calls } = make({ hasDesk: false })
  assert.match((await g.laptop()).error, /allow-gaming-switch\.sh/)
  assert.ok(!calls.some((c) => c[2] === 'start'))
})

test('tv: one tap brings Gaming Mode back and the desktop goes away', async () => {
  const { g, st } = make({ sddm: true })
  await g.laptop()
  const r = await g.tv()
  assert.equal(r.active, true)
  assert.equal(st.desk, false)
})

// the routes: a pairing key is needed, and the phone sends nothing that reaches a command
test('the /api/gaming routes need a key and only accept state, stop, start, laptop and tv', async () => {
  const base = mkdtempSync(join(tmpdir(), 'gm-'))
  mkdirSync(join(base, 'GitHub'))
  const auth = createAuth({ file: join(base, 'phones.json') })
  const key = auth.add('t').key
  const { g, calls } = make({ sddm: true })
  const server = createHub({ config: normalizeConfig({ root: join(base, 'GitHub'), allow: ['loopback'] }), auth, gaming: g })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const call = (path, k = key) => fetch(`http://127.0.0.1:${server.address().port}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(k ? { Authorization: `Bearer ${k}` } : {}) }, body: '{"unit":"evil.service","verb":"poweroff"}' })
  try {
    assert.equal((await call('/api/gaming/stop', null)).status, 401)
    assert.equal((await call('/api/gaming/poweroff')).status, 404)
    const r = await call('/api/gaming/laptop')
    assert.equal(r.status, 200)
    assert.equal((await r.json()).desktop.active, true)
    assert.ok(calls.every((c) => !c.join(' ').includes('evil') && !c.join(' ').includes('poweroff')))
  } finally {
    server.close()
  }
})

// --- automatic switch to the laptop screen ---
// a desktop that the login screen started: sddm active, plasmashell running, no gamescope
const stuck = { sddm: true, plasma: true, gs: false, auto: true }

test('status tells a login-screen desktop from real Gaming Mode', async () => {
  assert.equal((await make({ sddm: true, gs: true }).g.status()).session, 'gaming')
  assert.equal((await make(stuck).g.status()).session, 'desktop')
  assert.equal((await make({ sddm: false }).g.status()).session, 'none')
})

test('auto is off by default: nothing happens however often it checks', async () => {
  const { g, calls } = make({ ...stuck, auto: false })
  for (let i = 0; i < 5; i++) assert.equal(await g.tick(), null)
  assert.equal(calls.some((c) => c.includes('vibehub-desktop.service') && c.includes('start')), false)
})

test('auto waits for two checks in a row, then switches once to the laptop desktop', async () => {
  const { g, st } = make(stuck)
  assert.equal(await g.tick(), null) // first sight: wait
  const r = await g.tick() // second sight: switch
  assert.equal(r.desktop.active, true)
  assert.equal(st.desk, true)
  assert.equal(st.sddm, false)
})

test('one quiet check in between resets the count', async () => {
  const f = make(stuck)
  await f.g.tick()
  f.st.sddm = false // Gaming Mode stopped for a moment
  await f.g.tick()
  f.st.sddm = true
  assert.equal(await f.g.tick(), null) // counting starts again
})

test('auto never touches real Gaming Mode (gamescope running)', async () => {
  const { g, calls } = make({ ...stuck, gs: true })
  for (let i = 0; i < 4; i++) assert.equal(await g.tick(), null)
  assert.equal(calls.some((c) => c.includes('vibehub-desktop.service') && c.includes('start')), false)
})

test('auto does nothing without the one-tap desktop installed', async () => {
  const { g } = make({ ...stuck, hasDesk: false })
  for (let i = 0; i < 4; i++) assert.equal(await g.tick(), null)
})

test('starting Gaming Mode by hand pauses auto for 10 minutes', async () => {
  const { g, clock, st } = make({ ...stuck, sddm: false })
  await g.start()
  st.plasma = true // pretend a desktop sits there again
  for (let i = 0; i < 3; i++) assert.equal(await g.tick(), null)
  clock.t += 11 * 60_000
  await g.tick()
  assert.ok((await g.tick()).desktop.active)
})

test('auto switches at most twice, then leaves it alone', async () => {
  const { g, st } = make(stuck)
  for (let n = 0; n < 2; n++) {
    await g.tick()
    await g.tick()
    st.desk = false // the desktop closed again, login screen is back with a desktop
    st.sddm = true
  }
  for (let i = 0; i < 4; i++) assert.equal(await g.tick(), null)
})

test('a failed switch stops auto for good and says why', async () => {
  const { g } = make({ ...stuck, deskDies: true })
  await g.tick()
  await g.tick()
  const s = await g.status()
  assert.match(s.auto.note, /stopped/)
  for (let i = 0; i < 4; i++) assert.equal(await g.tick(), null)
})

test('turning auto on saves it and clears an earlier stop', async () => {
  const { g, store } = make({ ...stuck, deskDies: true })
  await g.tick()
  await g.tick()
  assert.ok((await g.status()).auto.note)
  const s = await g.setAuto(true)
  assert.equal(store.on, true)
  assert.equal(s.auto.note, '')
  assert.equal((await g.setAuto(false)).auto.on, false)
})
