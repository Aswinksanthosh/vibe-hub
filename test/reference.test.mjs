import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createAuth } from '../src/auth.mjs'
import { normalizeConfig } from '../src/config.mjs'
import { readFileSync } from 'node:fs'
import { deleteTask, parseLinks, parseRepos, parseTasks, readReference } from '../src/reference.mjs'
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

test('deleting a task removes that line and the notes under it, nothing else, and commits it', async () => {
  const v = mkdtempSync(join(tmpdir(), 'ref-del-'))
  writeFileSync(join(v, 'todo.md'), '# Todo\n\n## To do\n\n- [ ] **Keep me** (added 2026-12-20)\n- [ ] Remove me\n  - a note under it\n  - another note\n- [x] Remove me\n- [ ] Last one\n')
  const msgs = []
  const r = await deleteTask(v, 'Remove me', async (dir, m) => msgs.push([dir, m]))
  assert.deepEqual(r.tasks, ['Keep me', 'Last one'])
  assert.equal(r.saved, true)
  assert.equal(readFileSync(join(v, 'todo.md'), 'utf8'), '# Todo\n\n## To do\n\n- [ ] **Keep me** (added 2026-12-20)\n- [x] Remove me\n- [ ] Last one\n')
  assert.equal(msgs.length, 1)
  assert.equal(msgs[0][0], v)
  assert.match(msgs[0][1], /^todo: remove "Remove me"/)
})

test('deleting: an unknown, empty or too long task changes nothing; a failed commit is reported but the file is saved', async () => {
  const v = mkdtempSync(join(tmpdir(), 'ref-del2-'))
  const before = '- [ ] One\n- [ ] Two\n'
  writeFileSync(join(v, 'todo.md'), before)
  assert.match((await deleteTask(v, 'Nope', async () => {})).error, /not in todo\.md/)
  assert.match((await deleteTask(v, '', async () => {})).error, /No task/)
  assert.match((await deleteTask(v, 'x'.repeat(500), async () => {})).error, /No task/)
  assert.match((await deleteTask(join(v, 'missing'), 'One', async () => {})).error, /not found/)
  assert.equal(readFileSync(join(v, 'todo.md'), 'utf8'), before)
  const r = await deleteTask(v, 'One', async () => {
    throw new Error('no git')
  })
  assert.equal(r.saved, false)
  assert.deepEqual(r.tasks, ['Two'])
})

test('/api/reference/delete-task needs a key and deletes through the route', async () => {
  const base = mkdtempSync(join(tmpdir(), 'ref-hub2-'))
  mkdirSync(join(base, 'GitHub'))
  mkdirSync(join(base, 'vault'))
  writeFileSync(join(base, 'vault', 'todo.md'), '- [ ] one\n- [ ] two\n')
  const auth = createAuth({ file: join(base, 'phones.json') })
  const key = auth.add('t').key
  const commits = []
  const server = createHub({ config: normalizeConfig({ root: join(base, 'GitHub'), vaultDir: join(base, 'vault'), allow: ['loopback'] }), auth, referenceCommit: async (d, m) => commits.push(m) })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const call = (k, body) => fetch(`http://127.0.0.1:${server.address().port}/api/reference/delete-task`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(k ? { Authorization: `Bearer ${k}` } : {}) }, body: JSON.stringify(body) })
  try {
    assert.equal((await call(null, { text: 'one' })).status, 401)
    assert.equal(readFileSync(join(base, 'vault', 'todo.md'), 'utf8'), '- [ ] one\n- [ ] two\n')
    const r = await call(key, { text: 'one' })
    assert.equal(r.status, 200)
    assert.deepEqual((await r.json()).tasks, ['two'])
    assert.equal(commits.length, 1)
    assert.equal((await call(key, { text: 'one' })).status, 400)
  } finally {
    server.close()
  }
})
