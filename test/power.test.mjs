import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { spawnSync } from 'node:child_process'
import { createAuth } from '../src/auth.mjs'
import { normalizeConfig } from '../src/config.mjs'
import { createPower, LIMITS, MODES, SLEEP_CHOICES } from '../src/power.mjs'
import { createHub } from '../src/server.mjs'

// pretend powerprofilesctl, kreadconfig6/kwriteconfig6, qdbus6 and systemctl, with a pretend battery in a pretend /sys.
function fake({ profile = 'balanced', profiles = ['power-saver', 'balanced', 'performance'], sleep = { action: '1', secs: 900 }, limit = 100, hasBat = true, setup = true, deny = false, keeps = true, hasPpd = true, hasKde = true } = {}) {
  const calls = []
  const st = { profile, action: sleep.action, secs: sleep.secs, limit }
  const run = async (file, args) => {
    calls.push([file, ...args])
    if (file === 'powerprofilesctl') {
      if (!hasPpd) return { ok: false, out: '', err: 'not found' }
      if (args[0] === 'list') return { ok: true, out: profiles.map((p) => `${p === st.profile ? '*' : ' '} ${p}:\n    Driver: x`).join('\n\n') }
      if (args[0] === 'get') return { ok: true, out: st.profile }
      if (deny) return { ok: false, out: '', err: 'Error: Access denied (polkit)' }
      st.profile = args[1]
      return { ok: true, out: '' }
    }
    if (file === 'kreadconfig6') {
      if (!hasKde) return { ok: false, out: '', err: 'not found' }
      const key = args[args.indexOf('--key') + 1]
      return { ok: true, out: String(key === 'AutoSuspendAction' ? st.action : st.secs) }
    }
    if (file === 'kwriteconfig6') {
      const key = args[args.indexOf('--key') + 1]
      if (keeps && args[args.indexOf('--group') + 1] === 'AC') st[key === 'AutoSuspendAction' ? 'action' : 'secs'] = Number(args.at(-1))
      return { ok: true, out: '' }
    }
    if (file === 'qdbus6') return { ok: true, out: '' }
    if (file === 'systemctl' && args[0] === 'cat') return { ok: setup, out: '', err: '' }
    if (file === 'systemctl' && args.includes('start')) {
      if (deny) return { ok: false, out: '', err: 'Interactive authentication required.' }
      st.limit = Number(/@(\d+)\./.exec(args.at(-1))[1])
      return { ok: true, out: '' }
    }
    return { ok: false, out: '', err: 'unexpected' }
  }
  const sys = {
    ls: () => (hasBat ? ['ADP0', 'BAT0', 'ucsi-source-psy-USBC000:001'] : ['ADP0']),
    read: (f) => (hasBat && f.endsWith('BAT0/charge_control_end_threshold') ? String(st.limit) : null),
  }
  return { run, sys, calls, st }
}
const make = (o) => {
  const f = fake(o)
  return { ...f, p: createPower({ run: f.run, platform: 'linux', sys: f.sys }) }
}

test('only on Linux, and only when something can be controlled', async () => {
  assert.equal((await createPower({ run: fake().run, platform: 'win32' }).status()).supported, false)
  assert.equal((await make({ hasBat: false, hasPpd: false, hasKde: false }).p.status()).supported, false)
})

test('the state shows the mode, the sleep time in minutes and the charge limit', async () => {
  const s = await make({ profile: 'performance', limit: 50 }).p.status()
  assert.equal(s.supported, true)
  assert.deepEqual(s.mode, { available: true, current: 'turbo', have: ['saver', 'balanced', 'turbo'] })
  assert.equal(s.sleep.minutes, 15)
  assert.deepEqual(s.sleep.choices, SLEEP_CHOICES)
  assert.ok(SLEEP_CHOICES.includes(300), 'five hours is a choice')
  assert.deepEqual(s.limit, { available: true, percent: 50, choices: LIMITS, setup: true })
  assert.equal((await make({ sleep: { action: '0', secs: 900 } }).p.status()).sleep.minutes, 0, 'action 0 means never')
})

test('power mode: three fixed names, mapped to the real profile names', async () => {
  const { p, calls } = make()
  for (const [k, real] of Object.entries(MODES)) {
    assert.equal((await p.mode(k)).mode.current, k)
    assert.deepEqual(calls.filter((c) => c[1] === 'set').at(-1), ['powerprofilesctl', 'set', real])
  }
  for (const bad of ['turbo; reboot', 'performance', '', undefined, null, 5, '../x']) assert.match((await p.mode(bad)).error, /three power modes/, String(bad))
  assert.match((await make({ profiles: ['power-saver', 'balanced'] }).p.mode('turbo')).error, /does not offer/)
  assert.match((await make({ deny: true }).p.mode('saver')).error, /allow-power-control/)
})

test('sleep timer: only listed times, written for AC and battery, read back, never a free number', async () => {
  const { p, calls } = make()
  const r = await p.sleep(300)
  assert.equal(r.sleep.minutes, 300)
  assert.match(r.message, /5 hours/)
  const writes = calls.filter((c) => c[0] === 'kwriteconfig6')
  assert.ok(writes.some((c) => c.includes('Battery') && c.at(-1) === '18000'), '5 hours = 18000 seconds, also on battery')
  assert.ok(writes.every((c) => c.slice(0, 2).join(' ') === 'kwriteconfig6 --file' && c.includes('powerdevilrc')))
  assert.equal((await p.sleep(0)).sleep.minutes, 0)
  for (const bad of [7, -5, 301, '10;rm', '', null, undefined, 1.5]) assert.match((await p.sleep(bad)).error, /times in the list/, String(bad))
  assert.match((await make({ keeps: false }).p.sleep(60)).error, /did not keep/)
  assert.match((await make({ hasKde: false }).p.sleep(60)).error, /KDE power settings/)
})

test('charge limit: four fixed values, the setup is required, the result is read back', async () => {
  const { p, calls } = make()
  assert.equal((await p.limit(50)).limit.percent, 50)
  assert.deepEqual(calls.find((c) => c.includes('start')), ['systemctl', '--no-ask-password', 'start', 'vibehub-battery-limit@50.service'])
  assert.match((await p.limit(100)).message, /No charge limit/)
  for (const bad of [51, 0, 101, '50;reboot', '', null, undefined, '../../x']) assert.match((await p.limit(bad)).error, /limits in the list/, String(bad))
  assert.match((await make({ setup: false }).p.limit(50)).error, /allow-power-control/)
  assert.match((await make({ deny: true }).p.limit(50)).error, /allow-power-control/)
  assert.match((await make({ hasBat: false }).p.limit(50)).error, /no battery charge limit/)
})

test('the /api/power routes need a key, take only fixed choices, and reach no command', async () => {
  const base = mkdtempSync(join(tmpdir(), 'pw-'))
  mkdirSync(join(base, 'GitHub'))
  const auth = createAuth({ file: join(base, 'phones.json') })
  const key = auth.add('t').key
  const { p, calls } = make()
  const server = createHub({ config: normalizeConfig({ root: join(base, 'GitHub'), allow: ['loopback'] }), auth, power: p })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const call = (path, body, k = key) => fetch(`http://127.0.0.1:${server.address().port}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(k ? { Authorization: `Bearer ${k}` } : {}) }, body: JSON.stringify(body) })
  try {
    assert.equal((await call('/api/power/state', {}, null)).status, 401)
    assert.equal((await call('/api/power/reboot', {})).status, 404)
    assert.equal((await call('/api/power/state', {})).status, 200)
    const ok = await call('/api/power/mode', { mode: 'turbo' })
    assert.equal(ok.status, 200)
    assert.equal((await ok.json()).mode.current, 'turbo')
    assert.equal((await call('/api/power/mode', { mode: 'x; reboot' })).status, 400)
    assert.equal((await call('/api/power/sleep', { minutes: '5; reboot' })).status, 400)
    assert.equal((await call('/api/power/limit', { percent: 70 })).status, 400)
    assert.equal((await call('/api/power/limit', { percent: 80 })).status, 200)
    assert.ok(calls.every((c) => !c.join(' ').includes('reboot')))
  } finally {
    server.close()
  }
})

test('linux/allow-power-control.sh --print: four units only, no sudo, and a helper that refuses other numbers', { skip: process.platform === 'win32' }, () => {
  const script = join(import.meta.dirname, '..', 'linux', 'allow-power-control.sh')
  const r = spawnSync('bash', [script, '--print'], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  for (const n of LIMITS) assert.ok(r.stdout.includes(`vibehub-battery-limit@${n}.service`), String(n))
  assert.equal((r.stdout.match(/vibehub-battery-limit@\d+\.service"/g) || []).length, 4, 'exactly four unit names in the rule')
  assert.match(r.stdout, /net\.hadess\.PowerProfiles\.switch-profile/)
  assert.match(r.stdout, /subject\.user != /)
  assert.ok(!/\bsudo\b/.test(r.stdout.split('== /etc/polkit-1')[0]), 'the helper never calls sudo')
  // run the helper text with bad values: it must refuse before touching anything
  const helper = /== \/etc\/vibehub\/set-battery-limit\.sh ==\n([\s\S]*?)\n== \/etc\/systemd/.exec(r.stdout)[1]
  for (const bad of ['51', '0', '100;reboot', '$(id)', '']) {
    const h = spawnSync('sh', ['-c', helper, 'helper', bad], { encoding: 'utf8' })
    assert.equal(h.status, 1, `bad value ${JSON.stringify(bad)}`)
    assert.match(h.stderr, /bad value/)
  }
})
