import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const script = join(dirname(fileURLToPath(import.meta.url)), '..', 'linux', 'install.sh')

test('linux/install.sh --print shows a user service that starts the hub, and changes nothing', { skip: process.platform === 'win32' }, () => {
  const r = spawnSync('bash', [script, '--print'], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /ExecStart=\S*node \S*bin\/hub\.mjs/)
  assert.match(r.stdout, /WantedBy=default\.target/)
  assert.match(r.stdout, /Restart=on-failure/)
  assert.ok(!/\bsudo\b|User=root/.test(r.stdout))
})
