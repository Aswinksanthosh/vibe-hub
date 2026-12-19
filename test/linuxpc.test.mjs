import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { spawnSync } from 'node:child_process'
import { createAuth } from '../src/auth.mjs'
import { normalizeConfig } from '../src/config.mjs'
import { createLinuxPc } from '../src/linuxpc.mjs'
import { createHub } from '../src/server.mjs'

// pretend wpctl, playerctl, systemctl and steam.
function make({ deny = false, hasPlayer = true, hasWpctl = true, bigPicture = true, launchOk = true } = {}) {
  const calls = []
  const launched = []
  const st = { vol: 0.4, muted: false }
  const run = async (file, args) => {
    calls.push([file, ...args])
    if (file === 'wpctl') {
      if (!hasWpctl) return { ok: false, out: '', err: 'not found' }
      if (args[0] === 'get-volume') return { ok: true, out: `Volume: ${st.vol.toFixed(2)}${st.muted ? ' [MUTED]' : ''}` }
      if (args[0] === 'set-volume') st.vol = Math.min(1, Math.max(0, st.vol + (args.at(-1) === '5%+' ? 0.05 : -0.05)))
      if (args[0] === 'set-mute') st.muted = !st.muted
      return { ok: true, out: '' }
    }
    if (file === 'playerctl') return hasPlayer ? { ok: true, out: '' } : { ok: false, out: '', err: 'playerctl: not found' }
    if (file === 'systemctl') return deny ? { ok: false, out: '', err: 'Interactive authentication required.' } : { ok: true, out: '' }
    if (file === 'steam') return { ok: true, out: '' }
    return { ok: false, out: '', err: 'unexpected' }
  }
  const launch = async (file, args) => {
    launched.push([file, ...args])
    return { ok: launchOk }
  }
  const lpc = createLinuxPc({ run, launch, later: (fn) => fn(), exists: () => bigPicture, home: '/home/x', platform: 'linux' })
  return { lpc, calls, launched, st }
}

test('only on Linux', async () => {
  const w = createLinuxPc({ run: async () => ({ ok: true, out: '' }), platform: 'win32' })
  assert.equal((await w.status()).supported, false)
  assert.ok((await w.power('sleep')).error)
  assert.ok((await w.volume('up')).error)
})

test('status lists the volume, the media keys and only the apps that exist', async () => {
  const s = await make().lpc.status()
  assert.equal(s.supported, true)
  assert.equal(s.volume.percent, 40)
  assert.equal(s.media.available, true)
  assert.deepEqual(s.apps.map((a) => a.id), ['steam', 'bigpicture', 'steam-close'])
  assert.deepEqual((await make({ bigPicture: false }).lpc.status()).apps.map((a) => a.id), ['steam', 'steam-close'])
  assert.equal((await make({ hasPlayer: false }).lpc.status()).media.available, false)
})

test('power: three fixed words, the right command, and a refusal is reported', async () => {
  const m = make()
  assert.match((await m.lpc.power('sleep')).message, /sleep/i)
  await m.lpc.power('restart')
  await m.lpc.power('shutdown')
  assert.deepEqual(m.calls.filter((c) => c[0] === 'systemctl').map((c) => c.slice(1)), [['--no-ask-password', 'suspend'], ['--no-ask-password', 'reboot'], ['--no-ask-password', 'poweroff']])
  for (const bad of ['poweroff', 'sleep; reboot', '', null, 5, {}, ['sleep']]) assert.ok((await m.lpc.power(bad)).error, String(bad))
  assert.equal(m.calls.length, 3, 'a bad word runs nothing')
  assert.match((await make({ deny: true }).lpc.power('shutdown')).error, /allow-power-control/)
})

test('volume: 5 percent steps that never pass 100, mute toggles, and it reports the new level', async () => {
  const m = make()
  const up = await m.lpc.volume('up')
  assert.equal(up.volume.percent, 45)
  assert.deepEqual(m.calls.find((c) => c[1] === 'set-volume'), ['wpctl', 'set-volume', '-l', '1.0', '@DEFAULT_AUDIO_SINK@', '5%+'])
  assert.equal((await m.lpc.volume('down')).volume.percent, 40)
  assert.equal((await m.lpc.volume('mute')).volume.muted, true)
  assert.ok((await m.lpc.volume('up; reboot')).error)
  assert.ok((await make({ hasWpctl: false }).lpc.volume('up')).error)
})

test('media: three fixed words, and a clear message when there is no playerctl', async () => {
  const m = make()
  assert.ok((await m.lpc.media('play-pause')).message)
  assert.deepEqual(m.calls.at(-1), ['playerctl', 'play-pause'])
  assert.ok((await m.lpc.media('next')).message)
  assert.ok((await m.lpc.media('stop; id')).error)
  assert.match((await make({ hasPlayer: false }).lpc.media('next')).error, /playerctl/)
})

test('apps: only an id the hub listed; Big Picture only if its shortcut file exists', async () => {
  const m = make()
  assert.ok((await m.lpc.app('steam')).message)
  assert.ok((await m.lpc.app('bigpicture')).message)
  assert.deepEqual(m.launched, [['steam'], ['gtk-launch', 'bigpicture-laptop']])
  assert.ok((await m.lpc.app('steam-close')).message)
  assert.deepEqual(m.calls.at(-1), ['steam', '-shutdown'])
  for (const bad of ['konsole', '../steam', '', null, 'steam; id']) assert.ok((await m.lpc.app(bad)).error, String(bad))
  assert.ok((await make({ bigPicture: false }).lpc.app('bigpicture')).error, 'no shortcut file, no button')
  assert.ok((await make({ launchOk: false }).lpc.app('steam')).error)
})

test('the /api/lpc routes need a key, take only fixed words, and reach no command', async () => {
  const base = mkdtempSync(join(tmpdir(), 'lpc-'))
  mkdirSync(join(base, 'GitHub'))
  const auth = createAuth({ file: join(base, 'phones.json') })
  const key = auth.add('t').key
  const { lpc, calls } = make()
  const server = createHub({ config: normalizeConfig({ root: join(base, 'GitHub'), allow: ['loopback'] }), auth, lpc })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const call = (path, body, k = key) => fetch(`http://127.0.0.1:${server.address().port}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(k ? { Authorization: `Bearer ${k}` } : {}) }, body: JSON.stringify(body) })
  try {
    assert.equal((await call('/api/lpc/state', {}, null)).status, 401)
    assert.equal((await call('/api/lpc/format', {})).status, 404)
    assert.equal((await call('/api/lpc/state', {})).status, 200)
    assert.equal((await call('/api/lpc/volume', { action: 'up' })).status, 200)
    assert.equal((await call('/api/lpc/volume', { action: 'up; reboot' })).status, 400)
    assert.equal((await call('/api/lpc/power', { action: 'sleep; reboot' })).status, 400)
    assert.equal((await call('/api/lpc/app', { id: '/bin/sh' })).status, 400)
    assert.equal((await call('/api/lpc/media', {})).status, 400)
    assert.ok(calls.every((c) => ['wpctl', 'playerctl'].includes(c[0])), 'nothing else was run')
    // the Remote PC tab opens when the laptop controls work (no Windows PC module here)
    const av = await (await call('/api/availability', {})).json()
    assert.equal(av.items.pc.ok, false, 'no pc module and no Windows: the tab stays off in this pretend setup')
  } finally {
    server.close()
  }
})

test('the polkit rule lets the user power off / restart / suspend and nothing wider', { skip: process.platform === 'win32' }, () => {
  const r = spawnSync('bash', [join(import.meta.dirname, '..', 'linux', 'allow-power-control.sh'), '--print'], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  const rule = r.stdout.split('== /etc/polkit-1')[1]
  assert.match(rule, /login1\\\.\(power-off\|reboot\|suspend\)/)
  assert.ok(!/login1\.\*|\.\*/.test(rule.replace(/\(\.\*\)/g, '')), 'no wildcard action')
})

test('availability: the Remote PC tab opens on Linux when the laptop controls work', async () => {
  const base = mkdtempSync(join(tmpdir(), 'lpc2-'))
  mkdirSync(join(base, 'GitHub'))
  const auth = createAuth({ file: join(base, 'phones.json') })
  const key = auth.add('t').key
  const pc = { control: false, api: async () => ({ status: 404, body: {} }) }
  const mk = (lpc) => createHub({ config: normalizeConfig({ root: join(base, 'GitHub'), allow: ['loopback'] }), auth, pc, lpc })
  for (const [lpc, want] of [[make().lpc, true], [createLinuxPc({ run: async () => ({ ok: true, out: '' }), platform: 'win32' }), false], [null, false]]) {
    const server = mk(lpc)
    await new Promise((r) => server.listen(0, '127.0.0.1', r))
    try {
      const r = await fetch(`http://127.0.0.1:${server.address().port}/api/availability`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` }, body: '{}' })
      assert.equal((await r.json()).items.pc.ok, want)
    } finally {
      server.close()
    }
  }
})
