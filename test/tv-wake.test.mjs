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

function makeFakeTools(dir) {
  const log = join(dir, 'adb.log')
  const fakeAdb = join(dir, 'fake-adb.sh')
  writeFileSync(fakeAdb, `#!/usr/bin/env bash\necho "$*" >> "${log}"\nif [ "$1" = "connect" ]; then echo "connected to $2"; fi\n`, { mode: 0o755 })
  const fakeSleep = join(dir, 'fake-sleep.sh')
  writeFileSync(fakeSleep, '#!/usr/bin/env bash\nexit 0\n', { mode: 0o755 })
  const drm = join(dir, 'drm')
  mkdirSync(join(drm, 'card0-HDMI-A-3'), { recursive: true })
  writeFileSync(join(drm, 'card0-HDMI-A-3', 'status'), 'connected\n')
  return { log, fakeAdb, fakeSleep, drm }
}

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

test('tv-wake wakes TV (224), switches HDMI 3 (245), sets volume 30%, and applies night brightness (30)', { skip }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'tvwake-'))
  const { log, fakeAdb, fakeSleep, drm } = makeFakeTools(dir)
  writeFileSync(join(dir, 'tv-wake.env'), 'TV_IP=192.0.2.50\nTV_HDMI=3\nTV_VOL=30\nTV_LAT=40.00\nTV_LON=-75.70\n')
  const weather = JSON.stringify({ current: { is_day: 0, cloud_cover: 20, time: '2026-12-26T22:00' }, daily: { sunset: ['2026-12-26T16:25'] } })
  const r = spawnSync('bash', [wake], {
    encoding: 'utf8',
    env: { ...process.env, CONF_DIR: dir, DRM_DIR: drm, ADB_BIN: fakeAdb, SLEEP_BIN: fakeSleep, WEATHER_JSON: weather },
  })
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /TV awake and switched to HDMI 3/)
  assert.match(r.stdout, /TV volume set to 30%/)
  assert.match(r.stdout, /TV brightness: 30 \(night\)/)
  const calls = readFileSync(log, 'utf8')
  assert.match(calls, /connect 192\.0\.2\.50:5555/)
  assert.match(calls, /-s 192\.0\.2\.50:5555 shell input keyevent 224/)
  assert.match(calls, /-s 192\.0\.2\.50:5555 shell input keyevent 245/)
  assert.match(calls, /-s 192\.0\.2\.50:5555 shell cmd media_session volume --stream 3 --set 30/)
  assert.match(calls, /-s 192\.0\.2\.50:5555 shell input keyevent 176/)
})

test('tv-wake uses Reset on a sunny day and 55 on a cloudy day', { skip }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'tvwake-'))
  const { fakeAdb, fakeSleep, drm } = makeFakeTools(dir)
  writeFileSync(join(dir, 'tv-wake.env'), 'TV_IP=192.0.2.50\nTV_HDMI=3\nTV_LAT=40.00\nTV_LON=-75.70\n')

  const sunny = JSON.stringify({ current: { is_day: 1, cloud_cover: 15, time: '2026-12-26T12:00' }, daily: { sunset: ['2026-12-26T16:25'] } })
  const r1 = spawnSync('bash', [wake], {
    encoding: 'utf8',
    env: { ...process.env, CONF_DIR: dir, DRM_DIR: drm, ADB_BIN: fakeAdb, SLEEP_BIN: fakeSleep, WEATHER_JSON: sunny },
  })
  assert.equal(r1.status, 0, r1.stderr)
  assert.match(r1.stdout, /TV brightness: Reset \(sunny\)/)

  const cloudy = JSON.stringify({ current: { is_day: 1, cloud_cover: 85, time: '2026-12-26T12:00' }, daily: { sunset: ['2026-12-26T16:25'] } })
  const r2 = spawnSync('bash', [wake], {
    encoding: 'utf8',
    env: { ...process.env, CONF_DIR: dir, DRM_DIR: drm, ADB_BIN: fakeAdb, SLEEP_BIN: fakeSleep, WEATHER_JSON: cloudy },
  })
  assert.equal(r2.status, 0, r2.stderr)
  assert.match(r2.stdout, /TV brightness: 55 \(cloudy\)/)
})

test('tv-wake-install validates IP, HDMI, volume, and coordinates, writes env and unit, and removes cleanly', { skip }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'tvinst-'))
  const unitDir = join(dir, 'units')
  const fakeSys = join(dir, 'fake-systemctl.sh')
  writeFileSync(fakeSys, '#!/usr/bin/env bash\nexit 0\n', { mode: 0o755 })
  const env = { ...process.env, CONF_DIR: dir, UNIT_DIR: unitDir, SYSTEMCTL: fakeSys }

  assert.equal(spawnSync('bash', [install, 'not-an-ip', '3'], { env }).status, 2)
  assert.equal(spawnSync('bash', [install, '192.0.2.50', '9'], { env }).status, 2)
  assert.equal(spawnSync('bash', [install, '192.0.2.50', '3', '150'], { env }).status, 2)
  assert.equal(spawnSync('bash', [install, '192.0.2.50', '3', '30', 'abc', '-75'], { env }).status, 2)

  const ok = spawnSync('bash', [install, '192.0.2.50', '3', '30', '40.00', '-75.70'], { encoding: 'utf8', env })
  assert.equal(ok.status, 0, ok.stderr)
  assert.equal(readFileSync(join(dir, 'tv-wake.env'), 'utf8'), 'TV_IP=192.0.2.50\nTV_HDMI=3\nTV_VOL=30\nTV_LAT=40.00\nTV_LON=-75.70\n')
  assert.ok(existsSync(join(unitDir, 'vibehub-tv-wake.service')))

  const rm = spawnSync('bash', [install, '--remove'], { encoding: 'utf8', env })
  assert.equal(rm.status, 0, rm.stderr)
  assert.equal(existsSync(join(unitDir, 'vibehub-tv-wake.service')), false)
  assert.equal(existsSync(join(dir, 'tv-wake.env')), false)
})
