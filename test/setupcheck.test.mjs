import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { checkLaptopSetup } from '../src/setupcheck.mjs'

test('checkLaptopSetup reports full progress when all Linux features are installed', async () => {
  const root = mkdtempSync(join(tmpdir(), 'hubroot-'))
  const home = mkdtempSync(join(tmpdir(), 'hubhome-'))
  mkdirSync(join(root, 'RemoteTv'))
  mkdirSync(join(root, 'vibe-editing'))
  mkdirSync(join(home, '.config', 'remotetv'), { recursive: true })
  writeFileSync(join(home, '.config', 'remotetv', 'tv-wake.env'), 'TV_IP=192.0.2.50\n')

  const res = await checkLaptopSetup({
    platform: 'linux',
    root,
    home,
    hasCmd: async () => true,
    hasService: async () => true,
    hasFlatpak: async () => true,
  })
  assert.equal(res.done, res.total)
  assert.equal(res.percent, 100)
  assert.ok(res.items.some((i) => i.id === 'remotetv' && i.ok && i.steps.length === 5))
  assert.ok(res.items.some((i) => i.id === 'movies' && i.ok))
})

test('checkLaptopSetup reports partial and missing items with fix instructions on Windows', async () => {
  const root = mkdtempSync(join(tmpdir(), 'winroot-'))
  const home = mkdtempSync(join(tmpdir(), 'winhome-'))
  mkdirSync(join(root, 'RemoteTv'))

  const res = await checkLaptopSetup({
    platform: 'win32',
    root,
    home,
    hasCmd: async (c) => c === 'git',
    hasWinTask: async (t) => t === 'VibeHub',
  })
  assert.equal(res.platform, 'win32')
  assert.equal(res.items.find((i) => i.id === 'vibehub')?.ok, true)
  const tv = res.items.find((i) => i.id === 'remotetv')
  assert.equal(tv?.state, 'partial')
  assert.match(tv?.fix || '', /Setup-TV-Wake\.cmd/)
  const rpc = res.items.find((i) => i.id === 'remotepc')
  assert.equal(rpc?.state, 'missing')
  assert.ok(res.percent > 0 && res.percent < 100)
})
