import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, describe, test } from 'node:test'
import { createAuth } from '../src/auth.mjs'
import { normalizeConfig } from '../src/config.mjs'
import { createHub } from '../src/server.mjs'
import { createUpdateAll, findRemotePc } from '../src/updateall.mjs'

const tmp = () => mkdtempSync(join(tmpdir(), 'ua-'))
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
async function until(fn, ms = 3000) {
  const t = Date.now()
  while (Date.now() - t < ms) {
    if (await fn()) return
    await wait(10)
  }
  throw new Error('timed out')
}

/** Pretend programs: records the order of everything that happens. */
function make({ pulls = {}, remotePcDir = '/rp', runOk = true, restartFail = [], statePath = join(tmp(), 'u.json'), names = ['RemotePc', 'RemoteTv', 'vibe-edit', 'vibe-hub'], delay = 0, selfPull = null } = {}) {
  const calls = []
  let stateAtHubRestart = null
  const services = {
    restartMany: async (ids) => {
      calls.push(`restart:${ids.join('+')}`)
      if (ids.includes('hub')) stateAtHubRestart = JSON.parse(readFileSync(statePath, 'utf8'))
      return { results: ids.map((id) => ({ id, ok: !restartFail.includes(id), message: restartFail.includes(id) ? 'would not start' : 'Restarted and running.', ...(id === 'hub' ? { self: true } : {}) })), selfRestart: ids.includes('hub') }
    },
    restartSelf: () => calls.push('exit75'),
  }
  const ua = createUpdateAll({
    names: () => names,
    pull: async (n) => {
      calls.push(`pull:${n}`)
      if (delay) await wait(delay)
      return pulls[n] ?? { ok: true, changed: false, files: [], message: '' }
    },
    remotePc: () => remotePcDir,
    run: async (script, cwd) => {
      calls.push(`updater:${script}@${cwd}`)
      return { ok: runOk, out: runOk ? 'Updated to abc1234.' : 'download failed' }
    },
    services, statePath, selfName: 'vibe-hub', selfPull,
    serviceOf: (n) => ({ RemotePc: 'remotepc', RemoteTv: 'remotetv', 'vibe-edit': 'vibeedit', 'vibe-hub': 'hub' })[n] ?? null,
  })
  return { ua, calls, statePath, stateAtHubRestart: () => stateAtHubRestart }
}
const finished = async (ua) => {
  await until(() => ua.status()?.done === true)
  await wait(20)
  return ua.status()
}

describe('restart everything', () => {
  test('pulls every project, runs Remote PC\'s updater, restarts the rest, and the hub LAST', async () => {
    const { ua, calls } = make()
    assert.deepEqual(ua.start(), { started: true })
    const st = await finished(ua)
    assert.deepEqual(calls, [
      'pull:RemotePc', 'pull:RemoteTv', 'pull:vibe-edit', 'pull:vibe-hub',
      `updater:${join('/rp', 'bin', 'update.mjs')}@/rp`,
      'restart:remotetv+vibeedit', // Remote PC is NOT restarted again: its own updater already did
      'restart:hub', 'exit75',
    ])
    assert.deepEqual(st.steps.map((s) => s.status).filter((x) => x !== 'ok'), [])
    assert.ok(st.steps.some((s) => s.label === 'Restart Remote PC' && /updater restarted/.test(s.message)))
  })
  test('the hub\'s own folder is pulled even when it is not in the projects folder', async () => {
    const { ua, calls } = make({ names: ['vibe-edit'], selfPull: async () => (calls.push('pull:self'), { ok: true, changed: true, files: ['src/x.mjs'], message: '' }) })
    ua.start()
    const st = await finished(ua)
    assert.ok(calls.indexOf('pull:self') > calls.indexOf('pull:vibe-edit'), 'after the listed projects')
    assert.ok(st.steps.some((s) => s.label === 'Pull vibe-hub' && s.status === 'ok'))
    // and not twice when it IS in the list
    const m = make({ selfPull: async () => ({ ok: true, changed: false, files: [], message: '' }) })
    m.ua.start()
    const st2 = await finished(m.ua)
    assert.equal(st2.steps.filter((x) => x.label === 'Pull vibe-hub').length, 1)
  })
  test('the final result is on disk BEFORE the hub restarts itself, so the phone can read it afterwards', async () => {
    const m = make()
    m.ua.start()
    await finished(m.ua)
    const atRestart = m.stateAtHubRestart()
    assert.equal(atRestart.done, true)
    assert.equal(atRestart.steps.at(-1).label.startsWith('Restart Vibe Hub'), true)
    const fresh = createUpdateAll({ names: () => [], pull: async () => ({}), remotePc: () => null, services: {}, statePath: m.statePath })
    assert.equal(fresh.status().done, true, 'a new hub process reads the saved result')
  })
  test('a failing pull is reported but does not stop the rest', async () => {
    const { ua, calls } = make({ pulls: { RemoteTv: { ok: false, message: 'Your local changes would be overwritten' } } })
    ua.start()
    const st = await finished(ua)
    const tv = st.steps.find((s) => s.label === 'Pull RemoteTv')
    assert.equal(tv.status, 'failed')
    assert.match(tv.message, /overwritten/)
    assert.ok(calls.includes('restart:hub'))
    assert.match(st.steps.find((s) => s.label === 'Pull vibe-edit').message, /up to date/)
  })
  test('a pull that throws is a failed step, not a crash', async () => {
    const calls = []
    const ua = createUpdateAll({ names: () => ['a'], pull: async () => { throw new Error('git missing') }, remotePc: () => null, services: { restartMany: async (ids) => ({ results: ids.map((id) => ({ id, ok: true, message: 'ok' })), selfRestart: ids.includes('hub') }), restartSelf: () => calls.push('exit') }, statePath: join(tmp(), 'u.json') })
    ua.start()
    const st = await finished(ua)
    assert.equal(st.steps[0].status, 'failed')
    assert.match(st.steps[0].message, /git missing/)
  })
  test('Remote PC: no folder = skipped; failed updater = restarted the normal way instead', async () => {
    const a = make({ remotePcDir: null })
    a.ua.start()
    const sa = await finished(a.ua)
    assert.equal(sa.steps.find((s) => /Update Remote PC/.test(s.label)).status, 'skipped')
    assert.ok(a.calls.includes('restart:remotetv+vibeedit+remotepc'))
    const b = make({ runOk: false })
    b.ua.start()
    const sb = await finished(b.ua)
    assert.equal(sb.steps.find((s) => /Update Remote PC/.test(s.label)).status, 'failed')
    assert.ok(b.calls.includes('restart:remotetv+vibeedit+remotepc'), 'still restarted, so it is not left stopped')
  })
  test('a program that will not restart is shown as failed; the hub still restarts', async () => {
    const { ua, calls } = make({ restartFail: ['vibeedit'] })
    ua.start()
    const st = await finished(ua)
    assert.equal(st.steps.find((s) => s.label === 'Restart Vibe Edit').status, 'failed')
    assert.ok(calls.includes('restart:hub'))
  })
  test('one run at a time', async () => {
    const m = make()
    assert.deepEqual(m.ua.start(), { started: true })
    assert.deepEqual(m.ua.start(), { error: 'Already running.' })
    await finished(m.ua)
    await until(() => m.ua.start().started === true)
    await finished(m.ua)
  })
  test('new admin helper code is called out (only Install.cmd can load it)', async () => {
    const { ua } = make({ pulls: { 'vibe-hub': { ok: true, changed: true, files: ['README.md', 'admin/agent.mjs'] } } })
    ua.start()
    assert.match((await finished(ua)).notes[0], /Install\.cmd/)
    const other = make({ pulls: { 'vibe-hub': { ok: true, changed: true, files: ['README.md', 'src/away.mjs'] }, RemoteTv: { ok: true, changed: true, files: ['admin/x.mjs'] } } })
    other.ua.start()
    assert.deepEqual((await finished(other.ua)).notes, [])
  })
  test('a run that was cut off (hub stopped) is not shown as working forever', () => {
    const statePath = join(tmp(), 'u.json')
    writeFileSync(statePath, JSON.stringify({ running: true, done: false, steps: [{ label: 'Pull a', status: 'running', message: '' }], notes: [] }))
    const st = createUpdateAll({ names: () => [], pull: async () => ({}), remotePc: () => null, services: {}, statePath }).status()
    assert.equal(st.running, false)
    assert.equal(st.done, true)
    assert.equal(st.steps.at(-1).status, 'failed')
  })
})

describe('restart or update one project', () => {
  test('Update & restart for a normal program: pulls only that project and restarts only that program', async () => {
    const { ua, calls } = make()
    assert.deepEqual(ua.start({ only: 'RemoteTv' }), { started: true })
    const st = await finished(ua)
    assert.deepEqual(calls, ['pull:RemoteTv', 'restart:remotetv'])
    assert.deepEqual(st.steps.map((x) => x.label), ['Pull RemoteTv', 'Restart Remote TV'])
    assert.equal(st.only, 'RemoteTv')
    assert.ok(!calls.includes('exit75'), 'the hub is not restarted')
  })
  test('Restart only: nothing is pulled', async () => {
    const { ua, calls } = make()
    ua.start({ only: 'vibe-edit', pull: false })
    const st = await finished(ua)
    assert.deepEqual(calls, ['restart:vibeedit'])
    assert.deepEqual(st.steps.map((x) => x.label), ['Restart Vibe Edit'])
  })
  test('Remote PC: update uses its own updater (which restarts it); restart-only restarts it the normal way', async () => {
    const a = make()
    a.ua.start({ only: 'RemotePc' })
    const sa = await finished(a.ua)
    assert.deepEqual(a.calls, ['pull:RemotePc', `updater:${join('/rp', 'bin', 'update.mjs')}@/rp`])
    assert.ok(sa.steps.some((x) => x.label === 'Restart Remote PC' && /updater restarted/.test(x.message)))
    const b = make()
    b.ua.start({ only: 'RemotePc', pull: false })
    await finished(b.ua)
    assert.deepEqual(b.calls, ['restart:remotepc'], 'no updater, no pull')
    const c = make({ runOk: false })
    c.ua.start({ only: 'RemotePc' })
    await finished(c.ua)
    assert.deepEqual(c.calls.slice(-1), ['restart:remotepc'], 'a failed updater still ends with a normal restart')
  })
  test('the hub itself: pulled, then restarted last (only after the result is saved)', async () => {
    const m = make()
    m.ua.start({ only: 'vibe-hub' })
    const st = await finished(m.ua)
    assert.deepEqual(m.calls, ['pull:vibe-hub', 'restart:hub', 'exit75'])
    assert.equal(m.stateAtHubRestart().done, true)
    assert.ok(st.steps.some((x) => /Restart Vibe Hub/.test(x.label)))
  })
  test('a project that is not a program is only pulled, with a clear note', async () => {
    const { ua, calls } = make({ names: ['French-Notes', 'RemoteTv'] })
    ua.start({ only: 'French-Notes' })
    const st = await finished(ua)
    assert.deepEqual(calls, ['pull:French-Notes'])
    assert.equal(st.steps.at(-1).status, 'skipped')
    assert.match(st.steps.at(-1).message, /nothing to restart/)
  })
  test('an unknown project is refused and nothing runs; one run at a time still applies', async () => {
    const m = make({ delay: 60 })
    assert.deepEqual(m.ua.start({ only: '../x' }), { error: 'Unknown project.' })
    assert.deepEqual(m.ua.start({ only: 'RemoteTv' }), { started: true })
    assert.deepEqual(m.ua.start({ only: 'vibe-edit' }), { error: 'Already running.' })
    await finished(m.ua)
    assert.deepEqual(m.calls, ['pull:RemoteTv', 'restart:remotetv'])
  })
})

describe('finding Remote PC', () => {
  test('only the folder whose package is remortstartpc and that has the updater', () => {
    const root = tmp()
    for (const [name, pkg, updater] of [['RemoteTv', 'remotetv', true], ['Other', 'remortstartpc', false], ['RemotePc', 'remortstartpc', true]]) {
      mkdirSync(join(root, name, 'bin'), { recursive: true })
      writeFileSync(join(root, name, 'package.json'), JSON.stringify({ name: pkg }))
      if (updater) writeFileSync(join(root, name, 'bin', 'update.mjs'), '')
    }
    assert.equal(findRemotePc(root, ['RemoteTv', 'Other', 'RemotePc']), join(root, 'RemotePc'))
    assert.equal(findRemotePc(root, ['RemoteTv', 'Other', 'missing']), null)
  })
})

describe('restart everything api', () => {
  let server, port, key, m
  before(async () => {
    const base = tmp()
    const auth = createAuth({ file: join(base, 'p.json') })
    key = auth.add('t').key
    m = make({ delay: 120 })
    server = createHub({ config: normalizeConfig({ root: base, allow: ['loopback'] }), auth, updateAll: m.ua })
    await new Promise((r) => server.listen(0, '127.0.0.1', r))
    port = server.address().port
  })
  after(() => server.close())
  const call = (path, k = key) => fetch(`http://127.0.0.1:${port}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(k ? { Authorization: `Bearer ${k}` } : {}) }, body: '{}' })

  test('needs a paired phone', async () => {
    assert.equal((await call('/api/everything/start', '')).status, 401)
    assert.equal((await call('/api/everything/status', '')).status, 401)
  })
  test('one project: names are checked against the real project list', async () => {
    const r = await fetch(`http://127.0.0.1:${port}/api/everything/start`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` }, body: JSON.stringify({ only: '../../etc' }) })
    assert.equal(r.status, 409)
    assert.match((await r.json()).error, /Unknown project/)
  })
  test('start, watch, and a second start while running is refused', async () => {
    assert.equal((await (await call('/api/everything/status')).json()).state, null)
    assert.equal((await call('/api/everything/start')).status, 200)
    assert.equal((await call('/api/everything/start')).status, 409)
    await until(async () => (await (await call('/api/everything/status')).json()).state?.done === true)
    const st = (await (await call('/api/everything/status')).json()).state
    assert.ok(st.steps.length >= 6)
  })
})
