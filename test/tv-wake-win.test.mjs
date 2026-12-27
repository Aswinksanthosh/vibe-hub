import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  backlightKeyChunks,
  loadTvConfig,
  pickBrightness,
  runTvWake,
  saveTvConfig,
  validateTvConfig,
} from '../src/tv-wake.mjs'

const here = dirname(fileURLToPath(import.meta.url))

test('Setup-TV-Wake.cmd is pure ASCII with CRLF line endings', () => {
  const raw = readFileSync(join(here, '..', 'Setup-TV-Wake.cmd'), 'utf8')
  assert.ok(/^[\x00-\x7f]+$/.test(raw), 'must be pure ASCII')
  assert.ok(raw.includes('\r\n'), 'must use CRLF')
  assert.ok(!raw.replace(/\r\n/g, '').includes('\n'), 'no bare LF')
})

test('validateTvConfig accepts valid values and rejects bad IP, HDMI, volume or coords', () => {
  assert.deepEqual(validateTvConfig({ ip: '192.0.2.50', hdmi: 3, vol: 30, lat: 40.0, lon: -70.0 }), {
    ip: '192.0.2.50', hdmi: 3, vol: 30, lat: 40, lon: -70,
  })
  assert.throws(() => validateTvConfig({ ip: '999.1.1.1', hdmi: 3 }))
  assert.throws(() => validateTvConfig({ ip: '192.0.2.50', hdmi: 9 }))
  assert.throws(() => validateTvConfig({ ip: '192.0.2.50', hdmi: 3, vol: 120 }))
  assert.throws(() => validateTvConfig({ ip: '192.0.2.50', hdmi: 3, lat: 'bad', lon: -70 }))
})

test('saveTvConfig and loadTvConfig round-trip cleanly', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tvwin-'))
  const file = join(dir, 'tv-wake.json')
  saveTvConfig({ ip: '192.0.2.50', hdmi: 3, vol: 30, lat: 40, lon: -70 }, file)
  assert.deepEqual(loadTvConfig(file), { ip: '192.0.2.50', hdmi: 3, vol: 30, lat: 40, lon: -70 })
})

test('pickBrightness chooses Sunny=100, Cloudy=60, Evening=60, Night=30', () => {
  assert.deepEqual(pickBrightness({ current: { is_day: 1, cloud_cover: 10, time: '2026-12-26T12:00' }, daily: { sunset: ['2026-12-26T16:25'] } }), { level: 100, reason: 'sunny' })
  assert.deepEqual(pickBrightness({ current: { is_day: 1, cloud_cover: 80, time: '2026-12-26T12:00' }, daily: { sunset: ['2026-12-26T16:25'] } }), { level: 60, reason: 'cloudy' })
  assert.deepEqual(pickBrightness({ current: { is_day: 1, cloud_cover: 10, time: '2026-12-26T15:45' }, daily: { sunset: ['2026-12-26T16:25'] } }), { level: 60, reason: 'evening' })
  assert.deepEqual(pickBrightness({ current: { is_day: 0, cloud_cover: 10, time: '2026-12-26T22:00' }, daily: { sunset: ['2026-12-26T16:25'] } }), { level: 30, reason: 'night' })
})

test('backlightKeyChunks splits keys into chunks of at most 25', () => {
  const chunks = backlightKeyChunks(30)
  assert.ok(chunks.every((c) => c.length <= 25))
  assert.equal(chunks.flat().length, 2 + 100 + 30 + 3)
})

test('runTvWake skips when HDMI is disconnected and runs full sequence when connected', async () => {
  const calls = []
  const fakeRun = async (file, args) => {
    calls.push([file, ...args].join(' '))
    return { code: 0, stdout: args[0] === 'connect' ? 'connected to 192.0.2.50:5555' : '', stderr: '' }
  }
  const noop = async () => {}

  const skipped = await runTvWake({ ip: '192.0.2.50', hdmi: 3 }, { run: fakeRun, sleep: noop, checkHdmi: async () => false, adb: 'adb', log: () => {} })
  assert.equal(skipped.skipped, true)
  assert.equal(calls.length, 0)

  const res = await runTvWake(
    { ip: '192.0.2.50', hdmi: 3, vol: 30, lat: 40, lon: -70 },
    {
      run: fakeRun,
      sleep: noop,
      checkHdmi: async () => true,
      adb: 'adb',
      getWeather: async () => ({ current: { is_day: 0, cloud_cover: 0, time: '2026-12-26T22:00' }, daily: { sunset: ['2026-12-26T16:25'] } }),
      log: () => {},
    },
  )
  assert.equal(res.skipped, false)
  assert.deepEqual(res.brightness, { level: 30, reason: 'night' })
  assert.ok(calls.some((c) => c.includes('input keyevent 224')))
  assert.ok(calls.some((c) => c.includes('input keyevent 245')))
  assert.ok(calls.some((c) => c.includes('cmd media_session volume --stream 3 --set 30')))
  assert.ok(calls.some((c) => c.includes('input keyevent 176')))
})
