import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, test } from 'node:test'
import { createAuth } from '../src/auth.mjs'
import { normalizeConfig } from '../src/config.mjs'
import { clean, parse, readList, saveList, serialize, starter } from '../src/lists.mjs'
import { createHub } from '../src/server.mjs'

const tmp = (p) => mkdtempSync(join(tmpdir(), p))
const G = (dir, ...a) => execFileSync('git', ['-C', dir, '-c', 'user.name=T', '-c', 'user.email=t@example.invalid', ...a], { stdio: 'pipe' }).toString().trim()
const SAMPLE = `# Project list todo

## Try

- [ ] **Try 7 free AI GitHub repos** — added 2026-12-15
  - Video: [7 AI repos](https://youtu.be/abc)
  - Repos named: a, b
- [x] **Done thing**

## Parked

- [ ] Plain title — a note
`
function vaultWith(files = {}) {
  const v = tmp('lv-')
  G(v, 'init', '-q', '-b', 'main')
  for (const [f, t] of Object.entries(files)) writeFileSync(join(v, f), t)
  if (Object.keys(files).length) {
    G(v, 'add', '-A')
    G(v, 'commit', '-q', '-m', 'start')
  }
  return v
}

describe('the checklist and repository lists (todo.md, repos.md)', () => {
  test('parse and serialize: items, notes, done marks and the first lines survive a round trip', () => {
    const m = parse(SAMPLE)
    assert.equal(m.preface, '# Project list todo')
    assert.deepEqual(m.cats.map((c) => c.name), ['Try', 'Parked'])
    const it = m.cats[0].items[0]
    assert.deepEqual([it.done, it.title, it.meta, it.notes.length], [false, 'Try 7 free AI GitHub repos', 'added 2026-12-15', 2])
    assert.equal(m.cats[0].items[1].done, true)
    assert.equal(m.cats[1].items[0].title, 'Plain title', 'an item written without bold is understood too')
    const once = serialize(m)
    assert.equal(serialize(parse(once)), once, 'the second round trip changes nothing')
    assert.ok(once.includes('  - Video: [7 AI repos](https://youtu.be/abc)'), 'notes are kept exactly')
  })

  test('what the page sends is checked and rebuilt: no way to make a fake heading or item, limits, plain messages', () => {
    const evil = { preface: '# T\n## fake heading\n- [ ] fake item', cats: [{ name: '## Sneaky\nname', text: ['## not\n- [ ] x', 'ok line'], items: [{ done: 1, title: '**bold** \n title', meta: 'm\u0007', notes: ['## h', '- [ ] fake', '   ', 'tab\tnote'] }] }] }
    const c = clean(evil)
    const text = serialize(c)
    assert.ok(!/^## fake/m.test(text) && !/^- \[ \] fake/m.test(text), 'nothing from outside becomes a heading or an item')
    assert.equal(c.cats[0].name, 'Sneaky name')
    assert.equal(c.cats[0].items[0].done, false, 'done must be exactly true')
    assert.equal(c.cats[0].items[0].title, 'bold title')
    assert.equal(parse(text).cats.length, 1)
    assert.equal(parse(text).cats[0].items.length, 1)
    assert.throws(() => clean(null), /not valid/)
    assert.throws(() => clean({ cats: [{ name: '' }] }), /needs a name/)
    assert.throws(() => clean({ cats: [{ name: 'A' }, { name: 'a' }] }), /Two categories/)
    assert.throws(() => clean({ cats: [{ name: 'A', items: [{ title: ' ' }] }] }), /needs a title/)
    assert.throws(() => clean({ cats: Array.from({ length: 13 }, (_, i) => ({ name: `c${i}` })) }), /At most 12/)
    const many = { cats: [{ name: 'A', items: Array.from({ length: 401 }, (_, i) => ({ title: `t${i}` })) }] }
    assert.throws(() => clean(many), /At most 400/)
    const long = clean({ cats: [{ name: 'A', items: [{ title: 'x'.repeat(500), notes: Array.from({ length: 80 }, () => 'n'.repeat(900)) }] }] })
    assert.equal(long.cats[0].items[0].title.length, 200)
    assert.equal(long.cats[0].items[0].notes.length, 40)
    assert.equal(long.cats[0].items[0].notes[0].length, 400)
  })

  test('a missing file gives a starter list; the first save creates it and commits only that file', async () => {
    const v = vaultWith({ 'other.md': 'x\n' })
    writeFileSync(join(v, 'other.md'), 'changed but not staged by the Hub\n')
    const r = readList(v, 'todo')
    assert.equal(r.exists, false)
    assert.deepEqual(r.model.cats.map((c) => c.name), ['To do'])
    r.model.cats[0].items.push({ done: false, title: 'First', meta: '', notes: [] })
    const s = await saveList({ vaultDir: v, kind: 'todo', rev: r.rev, model: r.model })
    assert.equal(s.committed, true)
    assert.ok(existsSync(join(v, 'todo.md')))
    assert.match(G(v, 'log', '-1', '--format=%s'), /Todo list: edited from the Hub/)
    assert.equal(G(v, 'show', '--stat', '--format=', 'HEAD').split('\n').filter(Boolean).length, 2, 'one file changed (plus the summary line)')
    assert.match(G(v, 'status', '--short'), /M other\.md/, 'the other file is left alone')
    assert.equal(s.ahead, null, 'no upstream: nothing to say about pushing')
  })

  test('a save based on an old revision is refused (an AI edited the file meanwhile) and nothing is lost', async () => {
    const v = vaultWith({ 'todo.md': SAMPLE })
    const a = readList(v, 'todo')
    writeFileSync(join(v, 'todo.md'), SAMPLE + '- [ ] **Added by an AI**\n')
    a.model.cats[0].items[0].done = true
    const s = await saveList({ vaultDir: v, kind: 'todo', rev: a.rev, model: a.model })
    assert.equal(s.conflict, true)
    assert.ok(readFileSync(join(v, 'todo.md'), 'utf8').includes('Added by an AI'), 'the AI edit is still there')
    assert.ok(s.model.cats[1].items.some((i) => i.title === 'Added by an AI'), 'the page gets the newer list')
    const again = await saveList({ vaultDir: v, kind: 'todo', rev: s.rev, model: s.model })
    assert.equal(again.conflict, undefined)
  })

  test('only the two fixed lists exist; a vault that is not a Git folder still saves', async () => {
    const v = tmp('lv2-')
    assert.throws(() => readList(v, '../../etc/passwd'), /Unknown list/)
    await assert.rejects(saveList({ vaultDir: v, kind: 'nope', rev: '', model: starter('todo') }), /Unknown list/)
    const r = readList(v, 'repos')
    const s = await saveList({ vaultDir: v, kind: 'repos', rev: r.rev, model: r.model })
    assert.match(s.note, /not a Git folder/)
    assert.ok(existsSync(join(v, 'repos.md')))
  })

  test('a repo to try keeps its link and short description, and a task keeps its "Repo:" line, through save and read', async () => {
    const v = tmp('rt-')
    const model = {
      preface: '# Repositories to try',
      cats: [{ name: 'To try', text: [], items: [{ done: false, title: 'cool-tool', meta: '', notes: ['https://github.com/a/cool-tool', 'Edits videos from text. Seen in a video.'] }] }],
    }
    const r = readList(v, 'repos')
    const s = await saveList({ vaultDir: v, kind: 'repos', rev: r.rev, model })
    assert.deepEqual(s.model.cats[0].items[0].notes, ['https://github.com/a/cool-tool', 'Edits videos from text. Seen in a video.'])
    const back = readList(v, 'repos').model.cats[0].items[0]
    assert.equal(back.title, 'cool-tool')
    assert.equal(back.notes[0], 'https://github.com/a/cool-tool')
    assert.equal(starter('repos').cats[0].name, 'To try')
    const todo = { preface: '# Todo', cats: [{ name: 'To do', text: [], items: [{ done: false, title: 'Try it', meta: 'added 2026-12-20', notes: ['Repo: cool-tool', 'after lunch'] }] }] }
    const rt = readList(v, 'todo')
    await saveList({ vaultDir: v, kind: 'todo', rev: rt.rev, model: todo })
    assert.deepEqual(readList(v, 'todo').model.cats[0].items[0].notes, ['Repo: cool-tool', 'after lunch'])
  })

  test('routes: a paired phone only, a vault that is missing says so, saves conflict with 409, big lists are accepted', async (t) => {
    const dir = tmp('lr-')
    const root = join(dir, 'GitHub')
    mkdirSync(root)
    const vault = join(dir, 'vault-01')
    mkdirSync(vault)
    const auth = createAuth({ file: join(dir, 'p.json') })
    const k = auth.add('x').key
    const s = createHub({ config: normalizeConfig({ root, allow: ['loopback'], vaultDir: vault }), auth })
    t.after(() => s.close())
    await new Promise((r) => s.listen(0, '127.0.0.1', r))
    const base = `http://127.0.0.1:${s.address().port}`
    const post = (path, body, key = k) => fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: `Bearer ${key}` } : {}) }, body: JSON.stringify(body) })
    assert.equal((await post('/api/lists/get', { kind: 'todo' }, '')).status, 401)
    const g = await (await post('/api/lists/get', { kind: 'todo' })).json()
    assert.equal(g.exists, false)
    assert.equal((await post('/api/lists/get', { kind: 'bad' })).status, 400)
    const model = { ...g.model }
    model.cats = g.model.cats.map((c, i) => (i === 0 ? { ...c, items: Array.from({ length: 150 }, (_, n) => ({ done: false, title: `Item ${n} ${'x'.repeat(100)}`, meta: '', notes: [] })) } : c))
    const ok = await post('/api/lists/save', { kind: 'todo', rev: g.rev, model })
    assert.equal(ok.status, 200, 'a list bigger than the usual 4 KB request is fine')
    const j = await ok.json()
    const again = await post('/api/lists/save', { kind: 'todo', rev: g.rev, model })
    assert.equal(again.status, 409, 'the old revision is refused')
    assert.match((await again.json()).error, /changed on the laptop/)
    const bad = await post('/api/lists/save', { kind: 'todo', rev: j.rev, model: { cats: [{ name: '' }] } })
    assert.equal(bad.status, 400)
    // more than 320 KB is refused: the server cuts the connection (as it does for any oversized request)
    const huge = await post('/api/lists/save', { kind: 'todo', rev: j.rev, model: { cats: [{ name: 'A', items: [{ title: 'x'.repeat(400_000) }] }] } }).catch(() => null)
    assert.ok(huge === null || huge.status !== 200, 'a request over 320 KB is not accepted')
    const nov = createHub({ config: normalizeConfig({ root, allow: ['loopback'], vaultDir: join(dir, 'nope') }), auth })
    t.after(() => nov.close())
    await new Promise((r) => nov.listen(0, '127.0.0.1', r))
    const r404 = await fetch(`http://127.0.0.1:${nov.address().port}/api/lists/get`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${k}` }, body: '{}' })
    assert.equal(r404.status, 404)
    assert.match((await r404.json()).error, /vault folder was not found/)
  })
})
