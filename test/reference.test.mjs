import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createAuth } from '../src/auth.mjs'
import { normalizeConfig } from '../src/config.mjs'
import { parseLinks, parseRepos, parseTasks, readReference } from '../src/reference.mjs'
import { createHub } from '../src/server.mjs'

test('tasks: only the unchecked lines, five at most, with the count of the rest', () => {
  const md = '# Todo\n\n## To do\n\n- [ ] **One** (added 2026-12-20)\n- [x] done\n- [ ] Two\n- [ ] Three\n- [ ] Four\n- [ ] Five\n- [ ] Six\n- [ ] Seven\n'
  const r = parseTasks(md)
  assert.deepEqual(r.tasks, ['One', 'Two', 'Three', 'Four', 'Five'])
  assert.equal(r.more, 2)
  assert.deepEqual(parseTasks(''), { tasks: [], more: 0 })
})

test('repos: groups by heading, names and a short note, the notes under an item are left out', () => {
  const md = '# Repos\n\n## Editing\n\n- [ ] **a/b** \u2014 first note\n  - long detail\n- [ ] **c/d**\n\n## Empty\n\n## Other\n\n- [x] **e/f** - hyphen note\n'
  assert.deepEqual(parseRepos(md), [
    { name: 'Editing', items: [{ name: 'a/b', note: 'first note' }, { name: 'c/d', note: '' }] },
    { name: 'Other', items: [{ name: 'e/f', note: 'hyphen note' }] },
  ])
})

test('links: only http and https links are kept', () => {
  const md = '## Docs\n\n- [Remotion](https://www.remotion.dev) - video in code\n- [Bad](javascript:alert(1))\n- [Local](file:///etc/passwd)\n- [Plain](http://example.com)\n'
  assert.deepEqual(parseLinks(md), [{ name: 'Docs', items: [{ title: 'Remotion', url: 'https://www.remotion.dev', note: 'video in code' }, { title: 'Plain', url: 'http://example.com', note: '' }] }])
})

test('a missing vault says so; a vault without links.md just has no links', () => {
  assert.match(readReference(join(tmpdir(), 'no-such-vault-xyz')).error, /vault folder/)
  const v = mkdtempSync(join(tmpdir(), 'ref-'))
  writeFileSync(join(v, 'todo.md'), '- [ ] a\n')
  const r = readReference(v)
  assert.deepEqual(r, { tasks: ['a'], moreTasks: 0, repos: [], links: [] })
})

test('/api/reference needs a key and returns the three lists', async () => {
  const base = mkdtempSync(join(tmpdir(), 'ref-hub-'))
  mkdirSync(join(base, 'GitHub'))
  mkdirSync(join(base, 'vault'))
  writeFileSync(join(base, 'vault', 'todo.md'), '- [ ] one\n')
  writeFileSync(join(base, 'vault', 'repos.md'), '## Editing\n\n- [ ] **a/b**\n')
  const auth = createAuth({ file: join(base, 'phones.json') })
  const key = auth.add('t').key
  const server = createHub({ config: normalizeConfig({ root: join(base, 'GitHub'), vaultDir: join(base, 'vault'), allow: ['loopback'] }), auth })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const call = (k) => fetch(`http://127.0.0.1:${server.address().port}/api/reference`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(k ? { Authorization: `Bearer ${k}` } : {}) }, body: '{}' })
  try {
    assert.equal((await call(null)).status, 401)
    const d = await (await call(key)).json()
    assert.deepEqual(d.tasks, ['one'])
    assert.equal(d.repos[0].items[0].name, 'a/b')
  } finally {
    server.close()
  }
})
