import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const job = join(here, '..', 'linux', 'export-clips.sh')
const skip = process.platform === 'win32'

// Fake Steam clips and a fake ffmpeg that writes its arguments into the output file (last argument).
function world({ clips }) {
  const d = mkdtempSync(join(tmpdir(), 'clips-'))
  const root = join(d, 'clips'), out = join(d, 'out'), apps = join(d, 'apps')
  mkdirSync(root); mkdirSync(apps)
  writeFileSync(join(apps, 'appmanifest_4115450.acf'), '"AppState"\n{\n\t"appid"\t\t"4115450"\n\t"name"\t\t"Phantom Blade Zero"\n}\n')
  for (const [name, { old = true, streams = 2 }] of Object.entries(clips)) {
    const s = join(root, name, 'video', 'bg_1_2')
    mkdirSync(s, { recursive: true })
    for (let i = 0; i < streams; i++) {
      writeFileSync(join(s, `init-stream${i}.m4s`), 'I')
      writeFileSync(join(s, `chunk-stream${i}-00001.m4s`), 'A')
      writeFileSync(join(s, `chunk-stream${i}-00002.m4s`), 'B')
    }
    if (old) for (const f of readdirSync(s)) utimesSync(join(s, f), new Date(2020, 0, 1), new Date(2020, 0, 1))
  }
  const ff = join(d, 'fakeffmpeg')
  writeFileSync(ff, '#!/usr/bin/env bash\nargs=("$@"); out="${args[-1]}"; echo "$*" > "$out"\n')
  chmodSync(ff, 0o755)
  const run = (env = {}) => spawnSync('bash', [job], { encoding: 'utf8', env: { ...process.env, CLIPS_DIR: root, OUT_DIR: out, STEAMAPPS_DIR: apps, FFMPEG: ff, DONE_DIR: join(d, 'done'), VIDEO_DIR: join(d, 'video'), MIN_AGE_SECS: '45', ...env } })
  return { d, out, run, files: () => (existsSync(out) ? readdirSync(out).filter((f) => f.endsWith('.mp4')) : []) }
}

test('a finished clip becomes one .mp4 named after the game, with video and audio joined and no re-encoding', { skip }, () => {
  const w = world({ clips: { clip_4115450_20261220_021510: {} } })
  const r = w.run()
  assert.equal(r.status, 0)
  assert.deepEqual(w.files(), ['Phantom_Blade_Zero_20261220_021510.mp4'])
  const text = readFileSync(join(w.out, 'Phantom_Blade_Zero_20261220_021510.mp4'), 'utf8')
  assert.match(text, /-c copy/)
  assert.equal((text.match(/-i /g) || []).length, 2)
})

test('it does not convert twice, and KEEP_ORIGINALS=1 leaves the Steam clips alone', { skip }, () => {
  const w = world({ clips: { clip_4115450_20261220_021510: {} } })
  w.run({ KEEP_ORIGINALS: '1' })
  const r = w.run({ KEEP_ORIGINALS: '1' })
  assert.doesNotMatch(r.stdout, /Phantom/)
  assert.equal(w.files().length, 1)
  assert.ok(existsSync(join(w.d, 'clips', 'clip_4115450_20261220_021510', 'video', 'bg_1_2', 'init-stream0.m4s')))
})

test('a clip that Steam is still writing (changed seconds ago) waits for the next run', { skip }, () => {
  const w = world({ clips: { clip_4115450_20261220_021510: { old: false } } })
  w.run()
  assert.deepEqual(w.files(), [])
  w.run({ MIN_AGE_SECS: '0' })
  assert.equal(w.files().length, 1)
})

test('odd folder names are ignored, and an unknown game gets Game_<number>', { skip }, () => {
  const w = world({ clips: { 'clip_999_20261220_000001': {}, 'clip_x_y_z': {}, 'clip_999_20261220_000002_extra': {}, notaclip: {} } })
  w.run()
  assert.deepEqual(w.files(), ['Game_999_20261220_000001.mp4'])
})

test('a clip that cannot be converted is remembered and not retried every time', { skip }, () => {
  const w = world({ clips: { clip_4115450_20261220_021510: {} } })
  const r = w.run({ FFMPEG: 'false' })
  assert.equal(r.status, 0)
  assert.ok(existsSync(join(w.out, '.failed', 'clip_4115450_20261220_021510')))
  assert.deepEqual(w.files(), [])
})

test('a clip you delete (on the phone or the laptop) is not made again', { skip }, () => {
  const w = world({ clips: { clip_4115450_20261220_021510: {} } })
  w.run()
  rmSync(join(w.out, 'Phantom_Blade_Zero_20261220_021510.mp4'))
  w.run()
  assert.equal(w.files().length, 0)
})

test('the original Steam clip folder is deleted only after its .mp4 is made, and a failed clip is kept', { skip }, () => {
  const w = world({ clips: { clip_4115450_20261220_021510: {}, clip_4115450_20261220_021520: { streams: 0 } } })
  w.run()
  assert.deepEqual(w.files(), ['Phantom_Blade_Zero_20261220_021510.mp4'])
  assert.ok(!existsSync(join(w.d, 'clips', 'clip_4115450_20261220_021510')))
  assert.ok(existsSync(join(w.d, 'clips', 'clip_4115450_20261220_021520')))
})

test('an old long recording is deleted, one Steam is still writing is kept, and KEEP_ORIGINALS=1 keeps everything', { skip }, () => {
  const w = world({ clips: {} })
  const video = join(w.d, 'video')
  const mk = (name, old) => {
    mkdirSync(join(video, name), { recursive: true })
    const f = join(video, name, 'chunk-stream0-00001.m4s')
    writeFileSync(f, 'X')
    if (old) utimesSync(f, new Date(2020, 0, 1), new Date(2020, 0, 1))
  }
  mk('bg_4115450_20261220_010000', true)
  mk('bg_4115450_20261220_020000', false)
  w.run({ KEEP_ORIGINALS: '1' })
  assert.deepEqual(readdirSync(video).sort(), ['bg_4115450_20261220_010000', 'bg_4115450_20261220_020000'])
  w.run()
  assert.deepEqual(readdirSync(video), ['bg_4115450_20261220_020000'])
})
