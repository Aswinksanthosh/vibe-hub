import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const wake = join(here, '..', 'linux', 'tv-wake.sh')
const install = join(here, '..', 'linux', 'tv-wake-install.sh')
const skip = process.platform === 'win32' ? 'bash scripts need Linux' : false

test('tv-wake scripts have valid bash syntax', { skip }, () => {
  assert.equal(spawnSync('bash', ['-n', wake]).status, 0)
  assert.equal(spawnSync('bash', ['-n', install]).status, 0)
})

test('tv-wake skips when no HDMI cable is connected', { skip }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'tvwake-'))
  const drm = join(dir, 'drm')
  mkdirSync(join(drm, 'card0-HDMI-A-3'), { recursive: true })
  writeFileSync(join(drm, 'card0-HDMI-A-3', 'status'), 'disconnected\n')
  writeFileSync(join(dir, 'tv-wake.env'), 'TV_IP=192.0.2.50\nTV_HDMI=3\n')
  const r = spawnSync('bash', [wake], { encoding: 'utf8', env: { ...process.env, CONF_DIR: dir, DRM_DIR: drm } })
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /No HDMI cable connected/)
})

test('tv-wake connects over ADB, wakes TV (224), and switches to HDMI 3 (245) when connected', { skip }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'tvwake-'))
  const drm = join(dir, 'drm')
  mkdirSync(join(drm, 'card0-HDMI-A-3'), { recursive: true })
  writeFileSync(join(drm, 'card0-HDMI-A-3', 'status'), 'connected\n')
  writeFileSync(join(dir, 'tv-wake.env'), 'TV_IP=192.0.2.50\nTV_HDMI=3\n')
  const log = join(dir, 'adb.log')
  const fakeAdb = join(dir, 'fake-adb.sh')
  writeFileSync(fakeAdb, `#!/usr/bin/env bash\necho "$*" >> "${log}"\nif [ "$1" = "connect" ]; then echo "connected to $2"; fi\n`, { mode: 0o755 })
  const fakeSleep = join(dir, 'fake-sleep.sh')
  writeFileSync(fakeSleep, '#!/usr/bin/env bash\nexit 0\n', { mode: 0o755 })
  const r = spawnSync('bash', [wake], {
    encoding: 'utf8',
    env: { ...process.env, CONF_DIR: dir, DRM_DIR: drm, ADB_BIN: fakeAdb, SLEEP_BIN: fakeSleep },
  })
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /TV awake and switched to HDMI 3/)
  const calls = readFileSync(log, 'utf8')
  assert.match(calls, /connect 192\.0\.2\.50:5555/)
  assert.match(calls, /-s 192\.0\.2\.50:5555 shell input keyevent 224/)
  assert.match(calls, /-s 192\.0\.2\.50:5555 shell input keyevent 245/)
})

test('tv-wake-install validates IP and HDMI port, writes env and unit, and removes cleanly', { skip }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'tvinst-'))
  const unitDir = join(dir, 'units')
  const fakeSys = join(dir, 'fake-systemctl.sh')
  writeFileSync(fakeSys, '#!/usr/bin/env bash\nexit 0\n', { mode: 0o755 })
  const env = { ...process.env, CONF_DIR: dir, UNIT_DIR: unitDir, SYSTEMCTL: fakeSys }

  assert.equal(spawnSync('bash', [install, 'not-an-ip', '3'], { env }).status, 2)
  assert.equal(spawnSync('bash', [install, '192.0.2.50', '9'], { env }).status, 2)

  const ok = spawnSync('bash', [install, '192.0.2.50', '3'], { encoding: 'utf8', env })
  assert.equal(ok.status, 0, ok.stderr)
  assert.equal(readFileSync(join(dir, 'tv-wake.env'), 'utf8'), 'TV_IP=192.0.2.50\nTV_HDMI=3\n')
  assert.ok(existsSync(join(unitDir, 'vibehub-tv-wake.service')))

  const rm = spawnSync('bash', [install, '--remove'], { encoding: 'utf8', env })
  assert.equal(rm.status, 0, rm.stderr)
  assert.equal(existsSync(join(unitDir, 'vibehub-tv-wake.service')), false)
  assert.equal(existsSync(join(dir, 'tv-wake.env')), false)
})
