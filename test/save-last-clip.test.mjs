import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const job = join(here, '..', 'linux', 'save-last-clip.sh')
const skip = process.platform === 'win32'

// A fake running recording: 100 pieces per stream (3 seconds each), a fake ffprobe that says 3 seconds and a fake ffmpeg that writes its arguments.
function world({ pieces = 100, ageSecs = 10 } = {}) {
  const d = mkdtempSync(join(tmpdir(), 'slc-'))
  const video = join(d, 'video'), out = join(d, 'out'), apps = join(d, 'apps')
  const bg = join(video, 'bg_4115450_20261221_040905')
  mkdirSync(bg, { recursive: true })
  mkdirSync(apps)
  writeFileSync(join(apps, 'appmanifest_4115450.acf'), '"AppState"\n{\n\t"name"\t\t"Phantom Blade Zero"\n}\n')
  const when = new Date(Date.now() - ageSecs * 1000)
  for (const s of [0, 1]) {
    writeFileSync(join(bg, `init-stream${s}.m4s`), 'I')
    for (let i = 1; i <= pieces; i++) writeFileSync(join(bg, `chunk-stream${s}-${String(i).padStart(5, '0')}.m4s`), 'x')
  }
  for (const f of readdirSync(bg)) utimesSync(join(bg, f), when, when)
  const ff = join(d, 'fakeffmpeg')
  writeFileSync(ff, '#!/usr/bin/env bash\nargs=("$@"); out="${args[-1]}"; for a in "$@"; do case "$a" in *.mp4) [ -f "$a" ] && wc -c < "$a" >> "$out.in";; esac; done; echo "$*" > "$out"\n')
  const fp = join(d, 'fakeffprobe')
  writeFileSync(fp, '#!/usr/bin/env bash\necho 3.004\n')
  chmodSync(ff, 0o755)
  chmodSync(fp, 0o755)
  const run = (...a) => spawnSync('bash', [job, ...a], { encoding: 'utf8', env: { ...process.env, VIDEO_DIR: video, OUT_DIR: out, STEAMAPPS_DIR: apps, FFMPEG: ff, FFPROBE: fp } })
  return { out, run, files: () => (existsSync(out) ? readdirSync(out).filter((f) => f.endsWith('.mp4')) : []) }
}

test('saves the last 300 seconds of the running recording as one .mp4 named after the game, with no re-encoding', { skip }, () => {
  const w = world()
  const r = w.run('300')
  assert.equal(r.status, 0, r.stderr)
  const files = w.files()
  assert.equal(files.length, 1)
  assert.match(files[0], /^Phantom_Blade_Zero_\d{8}_\d{6}_last300s\.mp4$/)
  assert.match(readFileSync(join(w.out, files[0]), 'utf8'), /-c copy/)
})

test('a number from outside is cleaned: text becomes the default, out-of-range becomes the default', { skip }, () => {
  for (const bad of ['abc', '5', '99999', '1;rm -rf /']) {
    const w = world()
    const r = w.run(bad)
    assert.equal(r.status, 0, r.stderr)
    assert.match(w.files()[0], /_last300s\.mp4$/)
  }
})

test('says so when no game is being recorded (the newest recording is old) and makes no file', { skip }, () => {
  const w = world({ ageSecs: 600 })
  const r = w.run('300')
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /No game recording|stopped more than 2 minutes/)
  assert.deepEqual(w.files(), [])
})
