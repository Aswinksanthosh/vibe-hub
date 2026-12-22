import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, existsSync, writeFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const pick = join(here, '..', 'linux', 'pick-session.sh')
const skip = process.platform === 'win32'

// A pretend /sys/class/drm, /etc/environment.d and old sddm file.
function world({ ports, oldSddm = false }) {
  const d = mkdtempSync(join(tmpdir(), 'pick-'))
  const drm = join(d, 'drm'), envd = join(d, 'envd')
  mkdirSync(drm); mkdirSync(envd)
  for (const [name, state] of Object.entries(ports)) {
    mkdirSync(join(drm, name))
    writeFileSync(join(drm, name, 'status'), state + '\n')
  }
  const old = join(d, 'zz-vibehub-session.conf')
  if (oldSddm) writeFileSync(old, '[Autologin]\nSession=plasma.desktop\n')
  const run = () => spawnSync('bash', [pick], { encoding: 'utf8', env: { ...process.env, DRM_DIR: drm, ENV_DIR: envd, OLD_SDDM_FILE: old, WAIT_SECS: '0' } })
  const file = join(envd, 'zz-vibehub-tv.conf')
  return { d, envd, old, run, out: () => (existsSync(file) ? readFileSync(file, 'utf8') : null) }
}

test('an HDMI port that is connected writes the TV settings', { skip }, () => {
  const w = world({ ports: { 'card0-HDMI-A-3': 'connected', 'card1-eDP-1': 'connected' } })
  const r = w.run()
  assert.equal(r.status, 0)
  assert.match(w.out(), /^DRI_PRIME=1$/m)
  assert.match(w.out(), /^OUTPUT_CONNECTOR=HDMI-A-3,eDP-1,\*$/m)
  assert.match(r.stdout, /TV/)
})

test('the connector name is the one that is connected, not a fixed one (the TV can be on HDMI-A-1 or HDMI-A-2)', { skip }, () => {
  const a = world({ ports: { 'card1-HDMI-A-1': 'disconnected', 'card1-HDMI-A-2': 'connected', 'card1-eDP-1': 'connected' } })
  a.run()
  assert.match(a.out(), /^OUTPUT_CONNECTOR=HDMI-A-2,eDP-1,\*$/m)
  const b = world({ ports: { 'card0-HDMI-A-3': 'connected', 'card1-HDMI-A-1': 'connected' } })
  b.run()
  assert.match(b.out(), /^OUTPUT_CONNECTOR=HDMI-A-3,HDMI-A-1,eDP-1,\*$/m)
  const c = world({ ports: { 'card0-HDMI-A-3': 'connected', 'card1-HDMI-A-3': 'connected' } })
  c.run()
  assert.match(c.out(), /^OUTPUT_CONNECTOR=HDMI-A-3,eDP-1,\*$/m)
})

test('no HDMI cable writes nothing: Gaming Mode on the laptop screen', { skip }, () => {
  const w = world({ ports: { 'card0-HDMI-A-3': 'disconnected', 'card1-eDP-1': 'connected' } })
  const r = w.run()
  assert.equal(r.status, 0)
  assert.equal(w.out(), null)
  assert.match(r.stdout, /laptop screen/)
})

test('unplugging the cable removes the TV file from the last boot', { skip }, () => {
  const w = world({ ports: { 'card0-HDMI-A-3': 'connected' } })
  w.run()
  assert.ok(w.out())
  writeFileSync(join(w.d, 'drm', 'card0-HDMI-A-3', 'status'), 'disconnected\n')
  w.run()
  assert.equal(w.out(), null)
})

test('it removes the old first-version file that forced the desktop', { skip }, () => {
  const w = world({ ports: { 'card1-eDP-1': 'connected' }, oldSddm: true })
  w.run()
  assert.equal(existsSync(w.old), false)
})

test('it only ever writes its own one file, and never a session choice', { skip }, () => {
  const w = world({ ports: { 'card0-HDMI-A-3': 'connected' } })
  w.run()
  assert.deepEqual(readdirSync(w.envd), ['zz-vibehub-tv.conf'])
  assert.doesNotMatch(readFileSync(pick, 'utf8'), /Session=|Autologin\]\\n/)
})

test('screen-by-cable.sh --print changes nothing and shows the unit', { skip }, () => {
  const r = spawnSync('bash', [join(here, '..', 'linux', 'screen-by-cable.sh'), '--print'], { encoding: 'utf8' })
  assert.equal(r.status, 0)
  assert.match(r.stdout, /vibehub-pick-session/)
  assert.match(r.stdout, /ExecStart=\/etc\/vibehub\/pick-session\.sh/)
})
