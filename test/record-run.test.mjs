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

test('record-run: only start, stop or restart is accepted, and the syntax is fine', { skip }, () => {
  assert.equal(spawnSync('bash', ['-n', script]).status, 0)
  const r = spawnSync('bash', [script, 'start; rm -rf /'], { encoding: 'utf8' })
  assert.equal(r.status, 2)
  assert.match(r.stderr, /start, stop or restart/)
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

test('record-settings: writes the file for good words and refuses anything else', { skip }, () => {
  const set = join(here, '..', 'linux', 'record-settings.sh')
  const dir = mkdtempSync(join(tmpdir(), 'rec-'))
  const env = { ...process.env, CONF_DIR: dir }
  const ok = spawnSync('bash', [set, '1080', '60', '3600', 'medium', 'none'], { encoding: 'utf8', env })
  assert.equal(ok.status, 0, ok.stderr)
  assert.equal(readFileSync(join(dir, 'record.env'), 'utf8'), 'REC_RES=1080\nREC_FPS=60\nREC_LIMIT=3600\nREC_Q=medium\nREC_SOUND=none\n')
  for (const bad of [['4k', '60', '3600', 'medium', 'none'], ['1080', '60', '3600', 'medium', 'none; reboot'], ['1080', '60', '3600', 'ultra', 'none'], []]) {
    assert.equal(spawnSync('bash', [set, ...bad], { encoding: 'utf8', env }).status, 2)
  }
})

test('record-run start builds the recorder options from the saved settings', { skip }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'rec-'))
  writeFileSync(join(dir, 'record.env'), 'REC_RES=720\nREC_FPS=60\nREC_LIMIT=1800\nREC_Q=very_high\nREC_SOUND=none\n')
  const log = join(dir, 'calls.log')
  const fake = join(dir, 'fake.sh')
  writeFileSync(fake, `#!/usr/bin/env bash\necho "$*" >> ${log}\nexit 1\n`, { mode: 0o755 })
  const env = { ...process.env, CONF_DIR: dir, OUT_DIR: dir, PGREP: fake, PKILL: fake, SYSTEMCTL: fake, SYSTEMD_RUN: fake }
  spawnSync('bash', [script, 'start'], { encoding: 'utf8', env })
  const calls = readFileSync(log, 'utf8')
  assert.match(calls, /-w screen -f 60 -c mp4 -k h264 -q very_high -s 1280x720 -o /)
  assert.doesNotMatch(calls, /default_output/)
})

test('record-run restart: deletes only the old Recording file, keeps the replay paused, and starts a new recording', { skip }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'rec-'))
  writeFileSync(join(dir, 'recording'), '1700000000 1\nRecording_2026-12-23_10-00-00.mp4\n')
  writeFileSync(join(dir, 'Recording_2026-12-23_10-00-00.mp4'), 'old part')
  writeFileSync(join(dir, 'Replay_keep.mp4'), 'a replay clip')
  const log = join(dir, 'calls.log')
  const up = join(dir, 'up')
  writeFileSync(up, '')
  const mk = (name, body) => {
    const f = join(dir, name)
    writeFileSync(f, `#!/usr/bin/env bash\necho "${name} $*" >> ${log}\n${body}\n`, { mode: 0o755 })
    return f
  }
  const env = {
    ...process.env, CONF_DIR: dir, OUT_DIR: dir,
    PGREP: mk('pgrep', `[ -e ${up} ]`),
    PKILL: mk('pkill', `rm -f ${up}`),
    SYSTEMCTL: mk('systemctl', 'exit 0'),
    SYSTEMD_RUN: mk('systemd-run', `touch ${up}`),
  }
  const r = spawnSync('bash', [script, 'restart'], { encoding: 'utf8', env })
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /Cancelled\. The old part is deleted/)
  assert.equal(existsSync(join(dir, 'Recording_2026-12-23_10-00-00.mp4')), false)
  assert.equal(existsSync(join(dir, 'Replay_keep.mp4')), true)
  const calls = readFileSync(log, 'utf8')
  assert.match(calls, /systemd-run .*--unit=vibehub-record .*replay-run\.sh -w screen/)
  assert.doesNotMatch(calls, /start vibehub-replay\.service/)
  assert.match(readFileSync(join(dir, 'recording'), 'utf8'), /^\d{9,11} 1\nRecording_.*\.mp4\n$/)
})

test('record-run restart refuses a marker that names a path or a file that is not a Recording', { skip }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'rec-'))
  writeFileSync(join(dir, 'recording'), '1700000000 0\n../Replay_important.mp4\n')
  writeFileSync(join(dir, 'Replay_important.mp4'), 'keep me')
  const fake = join(dir, 'fake.sh')
  writeFileSync(fake, '#!/usr/bin/env bash\nexit 1\n', { mode: 0o755 })
  const env = { ...process.env, CONF_DIR: dir, OUT_DIR: dir, PGREP: fake, PKILL: fake, SYSTEMCTL: fake, SYSTEMD_RUN: fake }
  spawnSync('bash', [script, 'restart'], { encoding: 'utf8', env })
  assert.equal(existsSync(join(dir, 'Replay_important.mp4')), true)
})
