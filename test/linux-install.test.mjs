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

test('linux/update.sh and Update-Hub.cmd: fast-forward pull only, no sudo, ASCII with CRLF', { skip: process.platform === 'win32' }, async () => {
  const { readFileSync } = await import('node:fs')
  const { join } = await import('node:path')
  const { spawnSync } = await import('node:child_process')
  const root = join(import.meta.dirname, '..')
  const sh = readFileSync(join(root, 'linux', 'update.sh'), 'utf8')
  assert.equal(spawnSync('bash', ['-n', join(root, 'linux', 'update.sh')]).status, 0)
  assert.match(sh, /git pull --ff-only/)
  assert.ok(!/\bsudo\b|--force|reset --hard/.test(sh))
  const cmd = readFileSync(join(root, 'Update-Hub.cmd'), 'latin1')
  assert.ok(/^[\x00-\x7f]*$/.test(cmd), 'ASCII only')
  assert.ok(!/(^|[^\r])\n/.test(cmd), 'CRLF line ends')
  assert.match(cmd, /git pull --ff-only/)
  assert.ok(!/reset --hard|--force/.test(cmd))
})
