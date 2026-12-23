import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const script = join(here, '..', 'linux', 'record-run.sh')
const save = join(here, '..', 'linux', 'replay-save.sh')
const skip = process.platform === 'win32' ? 'bash scripts need Linux' : false

test('record-run: only start or stop is accepted, and the syntax is fine', { skip }, () => {
  assert.equal(spawnSync('bash', ['-n', script]).status, 0)
  const r = spawnSync('bash', [script, 'start; rm -rf /'], { encoding: 'utf8' })
  assert.equal(r.status, 2)
  assert.match(r.stderr, /start or stop/)
})

test('record-run stop with no recording says so and changes nothing', { skip }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'rec-'))
  const r = spawnSync('bash', [script, 'stop'], { encoding: 'utf8', env: { ...process.env, CONF_DIR: dir, OUT_DIR: dir } })
  assert.equal(r.status, 0)
  assert.match(r.stdout, /No recording is running/)
})

test('record-run stop: finishes the recording, removes the marker and turns the replay back on when it was on', { skip }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'rec-'))
  writeFileSync(join(dir, 'recording'), '1700000000 1\n')
  writeFileSync(join(dir, 'Recording_2026-12-23_10-00-00.mp4'), 'x')
  const log = join(dir, 'calls.log')
  const fake = join(dir, 'fake.sh')
  writeFileSync(fake, `#!/usr/bin/env bash\necho "$0 $*" >> ${log}\nexit 1\n`, { mode: 0o755 })
  const env = { ...process.env, CONF_DIR: dir, OUT_DIR: dir, PGREP: fake, PKILL: fake, SYSTEMCTL: fake, SYSTEMD_RUN: fake }
  const r = spawnSync('bash', [script, 'stop'], { encoding: 'utf8', env })
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /Saved Recording_2026-12-23_10-00-00\.mp4\. The instant replay is back on\./)
  assert.equal(existsSync(join(dir, 'recording')), false)
  const calls = readFileSync(log, 'utf8')
  assert.match(calls, /--user stop vibehub-record-limit\.timer/)
  assert.match(calls, /-INT -x gpu-screen-reco/)
  assert.match(calls, /--user start vibehub-replay\.service/)
})

test('replay-save refuses while a normal recording runs', { skip }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'rec-'))
  writeFileSync(join(dir, 'recording'), '1700000000 0\n')
  const r = spawnSync('bash', [save, '30'], { encoding: 'utf8', env: { ...process.env, CONF_DIR: dir } })
  assert.equal(r.status, 1)
  assert.match(r.stderr, /normal recording is running/)
})
