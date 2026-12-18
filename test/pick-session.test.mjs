import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, existsSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const pick = join(here, '..', 'linux', 'pick-session.sh')
const skip = process.platform === 'win32'

// A pretend /sys/class/drm, /etc/sddm.conf.d and /usr/share/wayland-sessions.
function world({ ports, sessions = ['gamescope-session-ogui-steam.desktop', 'plasma.desktop'], holo = 'gamescope-session-ogui-steam.desktop' }) {
  const d = mkdtempSync(join(tmpdir(), 'pick-'))
  const drm = join(d, 'drm'), conf = join(d, 'conf'), sess = join(d, 'sess')
  for (const p of [drm, conf, sess]) mkdirSync(p)
  for (const [name, state] of Object.entries(ports)) {
    mkdirSync(join(drm, name))
    writeFileSync(join(drm, name, 'status'), state + '\n')
  }
  for (const s of sessions) writeFileSync(join(sess, s), '[Desktop Entry]\n')
  if (holo) writeFileSync(join(conf, 'zz-holo-autologin.conf'), `[Autologin]\nSession=${holo}\n`)
  const run = () => spawnSync('bash', [pick], { encoding: 'utf8', env: { ...process.env, DRM_DIR: drm, CONF_DIR: conf, SESS_DIR: sess, WAIT_SECS: '0', CLEANUP_AFTER: '0' } })
  return { d, conf, run, out: () => (existsSync(join(conf, 'zz-vibehub-session.conf')) ? readFileSync(join(conf, 'zz-vibehub-session.conf'), 'utf8') : null) }
}

test('an HDMI port that is connected picks Gaming Mode', { skip }, () => {
  const w = world({ ports: { 'card0-HDMI-A-3': 'connected', 'card1-eDP-1': 'connected' } })
  const r = w.run()
  assert.equal(r.status, 0, r.stderr)
  assert.match(w.out(), /Session=gamescope-session-ogui-steam\.desktop/)
  rmSync(w.d, { recursive: true, force: true })
})

test('no HDMI cable (only the laptop panel) picks the desktop', { skip }, () => {
  const w = world({ ports: { 'card0-HDMI-A-3': 'disconnected', 'card1-HDMI-A-1': 'disconnected', 'card1-eDP-1': 'connected' } })
  w.run()
  assert.match(w.out(), /Session=plasma\.desktop/)
  rmSync(w.d, { recursive: true, force: true })
})

test('it uses the Gaming Mode session name Bazzite already has, and refuses odd text', { skip }, () => {
  const a = world({ ports: { 'card0-HDMI-A-1': 'connected' }, sessions: ['gamescope-session-steam.desktop', 'plasma.desktop'], holo: 'gamescope-session-steam.desktop' })
  a.run()
  assert.match(a.out(), /Session=gamescope-session-steam\.desktop/)
  const b = world({ ports: { 'card0-HDMI-A-1': 'connected' }, holo: 'x; rm -rf /' })
  b.run()
  assert.match(b.out(), /Session=gamescope-session-ogui-steam\.desktop/, 'an odd name falls back to the known one')
  for (const w of [a, b]) rmSync(w.d, { recursive: true, force: true })
})

test('a missing session file means it writes nothing and removes its own old file', { skip }, () => {
  const w = world({ ports: { 'card0-HDMI-A-1': 'connected' }, sessions: ['plasma.desktop'] })
  writeFileSync(join(w.conf, 'zz-vibehub-session.conf'), '[Autologin]\nSession=old\n')
  const r = w.run()
  assert.equal(r.status, 0)
  assert.equal(w.out(), null, 'with no valid session it leaves Bazzite alone')
  rmSync(w.d, { recursive: true, force: true })
})

test('it never touches Bazzite\'s own files', { skip }, () => {
  const w = world({ ports: { 'card1-eDP-1': 'connected' } })
  const before = readFileSync(join(w.conf, 'zz-holo-autologin.conf'), 'utf8')
  w.run()
  assert.equal(readFileSync(join(w.conf, 'zz-holo-autologin.conf'), 'utf8'), before)
  rmSync(w.d, { recursive: true, force: true })
})

test('screen-by-cable.sh --print changes nothing and shows the unit', { skip }, () => {
  const r = spawnSync('bash', [join(here, '..', 'linux', 'screen-by-cable.sh'), '--print'], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /Before=sddm\.service/)
  assert.match(r.stdout, /Type=oneshot/)
  assert.match(r.stdout, /WantedBy=graphical\.target/)
})

test('the file is only for this boot: the script asks systemd to remove it again (so "Switch to Desktop" still works)', { skip }, () => {
  const src = readFileSync(pick, 'utf8')
  assert.match(src, /systemd-run[^\n]*--on-active="\$CLEANUP_AFTER"[^\n]*rm -f "\$OUT"/)
  assert.match(src, /CLEANUP_AFTER:-60/)
})
