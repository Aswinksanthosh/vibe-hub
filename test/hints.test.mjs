import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { test } from 'node:test'

// hints.js is a plain browser script: load it the way the page does and call its functions.
const ctx = {}
runInNewContext(readFileSync(new URL('../src/web/hints.js', import.meta.url), 'utf8') + '\nthis.cHintFor = cHintFor; this.cRedact = cRedact; this.cClaudeText = cClaudeText', ctx)
const { cHintFor, cRedact, cClaudeText } = ctx

test('a clean run needs no hint', () => {
  assert.equal(cHintFor('done', 0, 'all fine'), '')
})

test('common errors are explained in plain words', () => {
  assert.match(cHintFor('done', 1, 'Access is denied.'), /administrator/i)
  assert.match(cHintFor('done', 1, "'foo' is not recognized as an internal or external command"), /does not know that command/)
  assert.match(cHintFor('done', 128, 'fatal: not a git repository'), /not a Git project/)
  assert.match(cHintFor('done', 1, 'mount: Read-only file system'), /read-only/)
  assert.match(cHintFor('done', 1, 'ping: Could not resolve host'), /internet|Tailscale/)
})

test('an unknown error still tells the owner what to do', () => {
  assert.match(cHintFor('done', 7, 'something odd'), /exit code 7.*Copy for Claude/)
})

test('stopped and error states have their own words', () => {
  assert.match(cHintFor('stopped', null, ''), /stopped/)
  assert.match(cHintFor('error', null, ''), /could not start/)
})

test('names, keys and addresses are removed from what is copied for Claude', () => {
  const text = [
    'C:\\Users\\Someone\\Documents\\x',
    '/home/someone/.config',
    'http://100.101.102.103:8800/?k=abcDEF123456',
    'Authorization: Bearer abcdef1234567890',
    'token ghp_abcdefghijklmnopqrstuvwxyz123456',
    'laptop-name.tail1234.ts.net',
    'me@example.com',
    '0123456789abcdef0123456789abcdef0123',
  ].join('\n')
  const out = cRedact(text)
  for (const secret of ['Someone', 'someone', '100.101.102.103', 'abcDEF123456', 'abcdef1234567890', 'ghp_', 'tail1234', 'me@example.com', '0123456789abcdef0123456789abcdef0123']) assert.ok(!out.includes(secret), `${secret} should be gone`)
  assert.match(out, /C:\\Users\\<user>\\Documents/)
})

test('the Claude copy has the command, result and only the last lines', () => {
  const lines = Array.from({ length: 400 }, (_, i) => `line ${i}`).join('\n')
  const t = cClaudeText('git pull', 'done', 1, 3, lines)
  assert.match(t, /git pull/)
  assert.match(t, /exit code 1 after 3s/)
  assert.match(t, /line 399/)
  assert.ok(!t.includes('line 10\n'))
})
