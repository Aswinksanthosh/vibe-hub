import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const save = join(here, '..', 'linux', 'replay-save.sh')
const service = join(here, '..', 'linux', 'replay-service.sh')
const skip = process.platform === 'win32'

// Fake pgrep / pkill: pgrep says "running" (or not); pkill writes a new .mp4 the way the recorder does.
function world({ running = true, writes = true } = {}) {
  const d = mkdtempSync(join(tmpdir(), 'rp-'))
  const out = join(d, 'out')
  mkdirSync(out)
  const pg = join(d, 'fakepgrep'), pk = join(d, 'fakepkill')
  writeFileSync(pg, `#!/usr/bin/env bash\nexit ${running ? 0 : 1}\n`)
  writeFileSync(pk, `#!/usr/bin/env bash\necho "$@" > "${join(d, 'pkill-args')}"\n${writes ? `echo v > "${join(out, 'Replay_2026-12-22_10-00-00.mp4')}"` : ':'}\n`)
  chmodSync(pg, 0o755); chmodSync(pk, 0o755)
  return { d, out, env: { ...process.env, OUT_DIR: out, PGREP: pg, PKILL: pk } }
}

test('replay-save: signals the recorder by its fixed name and reports the new file', { skip }, () => {
  const w = world()
  const r = spawnSync('bash', [save], { env: w.env, encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /Saved Replay_2026-12-22_10-00-00\.mp4/)
  assert.equal(readFileSync(join(w.d, 'pkill-args'), 'utf8').trim(), '-USR1 -x gpu-screen-reco')
})

test('replay-save: each length uses its own signal, other lengths are refused', { skip }, () => {
  for (const [secs, sig] of [['30', '-36'], ['60', '-37'], ['300', '-38'], ['600', '-USR1']]) {
    const w = world()
    const r = spawnSync('bash', [save, secs], { env: w.env, encoding: 'utf8' })
    assert.equal(r.status, 0, r.stderr)
    assert.equal(readFileSync(join(w.d, 'pkill-args'), 'utf8').trim(), sig + ' -x gpu-screen-reco')
  }
  const w = world()
  const r = spawnSync('bash', [save, '45; rm -rf /'], { env: w.env, encoding: 'utf8' })
  assert.equal(r.status, 2)
  assert.equal(existsSync(join(w.d, 'pkill-args')), false)
})

test('replay-save: says plainly when the service is not running and sends no signal', { skip }, () => {
  const w = world({ running: false })
  const r = spawnSync('bash', [save], { env: w.env, encoding: 'utf8' })
  assert.equal(r.status, 1)
  assert.match(r.stderr, /not running/)
  assert.equal(existsSync(join(w.d, 'pkill-args')), false)
})

test('replay-save: fails with a pointer to the doctor when no file shows up', { skip, timeout: 30000 }, () => {
  const w = world({ writes: false })
  const r = spawnSync('bash', [save], { env: w.env, encoding: 'utf8' })
  assert.equal(r.status, 1)
  assert.match(r.stderr, /--doctor/)
})

test('replay-service: refuses an unknown option and has syntax that bash accepts', { skip }, () => {
  assert.equal(spawnSync('bash', ['-n', service]).status, 0)
  assert.equal(spawnSync('bash', ['-n', save]).status, 0)
  const r = spawnSync('bash', [service, '--nope'], { encoding: 'utf8' })
  assert.equal(r.status, 2)
})
