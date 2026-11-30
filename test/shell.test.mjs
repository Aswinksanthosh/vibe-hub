import assert from 'node:assert/strict'
import { tmpdir } from 'node:os'
import { describe, test } from 'node:test'
import { createShell } from '../src/shell.mjs'

const wait = (ms) => new Promise((r) => setTimeout(r, ms))
async function finish(shell, id) {
  for (let i = 0; i < 100; i++) {
    const j = shell.job(id)
    if (j.status !== 'running') return j
    await wait(50)
  }
  throw new Error('did not finish')
}
const make = (o = {}) => createShell({ defaultDir: tmpdir(), ...o })

describe('shell', () => {
  test('runs a command and keeps its output and exit code', async () => {
    const s = make()
    const { id } = s.start('echo hello; echo oops 1>&2; exit 3')
    const j = await finish(s, id)
    assert.equal(j.status, 'done')
    assert.equal(j.code, 3)
    assert.match(j.text, /hello/)
    assert.match(j.text, /oops/)
  })
  test('hands out only what is new from an offset', async () => {
    const s = make()
    const { id } = s.start('echo one; sleep 0.3; echo two')
    await wait(150)
    const a = s.job(id, 0)
    assert.match(a.text, /one/)
    assert.doesNotMatch(a.text, /two/)
    const b = await finish(s, id)
    assert.match(s.job(id, a.next).text, /two/)
    assert.doesNotMatch(s.job(id, a.next).text, /one/)
    assert.equal(b.status, 'done')
  })
  test('a prompt can be answered through stdin (the "press Y" case)', async () => {
    const s = make()
    const { id } = s.start('printf "Continue? (y/n) "; read a; echo "you said $a"')
    await wait(200)
    assert.equal(s.stdin(id, 'y'), true)
    const j = await finish(s, id)
    assert.match(j.text, /you said y/)
  })
  test('stop kills the command and everything it started', async () => {
    const s = make()
    const { id } = s.start('sleep 30; echo never')
    await wait(150)
    assert.equal(s.kill(id), true)
    const j = await finish(s, id)
    assert.equal(j.status, 'stopped')
    assert.doesNotMatch(j.text, /never/)
    assert.equal(s.kill(id), false)
  })
  test('runs in the folder it is given', async () => {
    const s = make()
    const { id } = s.start('pwd', '/usr')
    assert.match((await finish(s, id)).text, /\/usr/)
  })
  test('empty and too many commands are refused', async () => {
    const s = make()
    assert.ok(s.start('   ').error)
    assert.ok(s.start('x'.repeat(5000)).error)
    const ids = [1, 2, 3].map(() => s.start('sleep 5').id)
    assert.ok(ids.every(Boolean))
    assert.match(s.start('echo no').error, /already running/)
    s.killAll()
    await wait(200)
  })
  test('output is capped and the offset keeps counting', async () => {
    const s = make()
    const { id } = s.start('i=0; while [ $i -lt 30000 ]; do echo "line number $i padding padding padding"; i=$((i+1)); done')
    const j = await finish(s, id)
    assert.ok(j.text.length <= 200_000)
    assert.ok(j.next > 200_000)
    assert.equal(s.job(id, 0).truncated, true)
  })
  test('a command that runs too long is stopped', async () => {
    const s = make({ maxRuntimeMs: 200 })
    const { id } = s.start('sleep 10')
    const j = await finish(s, id)
    assert.equal(j.status, 'stopped')
    assert.match(j.text, /maximum time/)
  })
  test('list shows the newest first', async () => {
    const s = make()
    const a = s.start('echo a').id
    await finish(s, a)
    const b = s.start('echo b').id
    await finish(s, b)
    assert.deepEqual(s.list().map((j) => j.command), ['echo b', 'echo a'])
  })
})
