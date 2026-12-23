import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createAuth } from '../src/auth.mjs'
import { normalizeConfig } from '../src/config.mjs'
import { createHub } from '../src/server.mjs'
import { createTrylist, loadCatalogue, MARKS, reposMarkdown } from '../src/trylist.mjs'

const cat = loadCatalogue()
const DAY = 86_400_000

test('the list: every entry is complete and uses only values the page knows', () => {
  const catIds = new Set(cat.cats.map((c) => c.id))
  const seen = new Set()
  assert.ok(cat.items.length >= 34)
  assert.equal(cat.items[0].cat, 'design', 'website design repos come first')
  for (const it of cat.items) {
    assert.match(it.id, /^[a-z0-9-]+$/, it.id)
    assert.ok(!seen.has(it.id), `duplicate id ${it.id}`)
    seen.add(it.id)
    assert.match(it.url, /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+$/, `${it.id}: link`)
    assert.ok(catIds.has(it.cat), `${it.id}: category`)
    assert.ok(['low', 'medium', 'high'].includes(it.risk), `${it.id}: risk`)
    assert.ok(Number.isInteger(it.tokens) && it.tokens >= 0, `${it.id}: tokens`)
    assert.match(it.updated, /^\d{4}-\d{2}-\d{2}$/, `${it.id}: date`)
    assert.ok(it.updated <= cat.checked, `${it.id}: updated after it was checked`)
    for (const f of it.flags) assert.ok(Object.hasOwn(cat.flags, f), `${it.id}: unknown flag ${f}`)
    for (const k of ['name', 'license', 'what', 'watch']) assert.ok(typeof it[k] === 'string' && it[k].trim() && it[k].length <= 400, `${it.id}: ${k}`)
    // a command is copied by hand into a terminal: one plain line, no control characters
    assert.ok(typeof it.install === 'string' && it.install.length <= 200 && /^[\x20-\x7e]*$/.test(it.install), `${it.id}: install`)
  }
})

test('every tag and risk level has a short label and a plain meaning for the page', () => {
  for (const [k, f] of Object.entries(cat.flags)) assert.ok(f.label.length <= 20 && f.meaning.length >= 10, `flag ${k}`)
  assert.deepEqual(Object.keys(cat.risks), ['low', 'medium', 'high'])
})

test('the list is honest about itself: npx commands carry the npx flag, and stale means no update for 6 months', () => {
  const checked = Date.parse(cat.checked)
  for (const it of cat.items) {
    if (/\b(npx|npm init)\b/.test(it.install)) assert.ok(it.flags.includes('npx'), `${it.id}: its command runs code from npm but has no npx flag`)
    if (/\b(uv tool install|pip install|uvx)\b/.test(it.install)) assert.ok(it.flags.includes('pypi'), `${it.id}: its command runs code from PyPI but has no pypi flag`)
    const old = (checked - Date.parse(it.updated)) / DAY > 183
    assert.equal(it.flags.includes('stale'), old, `${it.id}: stale flag does not match its date`)
    if (it.flags.includes('hook')) assert.notEqual(it.risk, 'low', `${it.id}: a hook is never low risk`)
  }
})

test('marks: set, change, clear, and keep after a restart', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'try-')), 'marks.json')
  const id = cat.items[0].id
  const a = createTrylist({ file, catalogue: cat })
  assert.deepEqual(a.state().marks, {})
  assert.deepEqual(a.mark(id, 'try').marks, { [id]: 'try' })
  assert.deepEqual(a.mark(id, 'tried').marks, { [id]: 'tried' })
  assert.deepEqual(createTrylist({ file, catalogue: cat }).state().marks, { [id]: 'tried' })
  assert.deepEqual(a.mark(id, '').marks, {})
  assert.deepEqual(MARKS, ['try', 'tried', 'skip'])
})

test('marks: an unknown repo or mark is refused and nothing is written', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'try-')), 'marks.json')
  const t = createTrylist({ file, catalogue: cat })
  for (const [id, m] of [['nope', 'try'], ['../etc', 'try'], [cat.items[0].id, 'delete'], [cat.items[0].id, '<b>'], [null, 'try'], [{}, 'try']]) assert.ok(t.mark(id, m).error, `${String(id)} ${m}`)
  assert.throws(() => readFileSync(file), /ENOENT/)
})

test('marks: a damaged or edited file can never put anything else on the page', () => {
  const dir = mkdtempSync(join(tmpdir(), 'try-'))
  const file = join(dir, 'marks.json')
  const id = cat.items[0].id
  const t = createTrylist({ file, catalogue: cat })
  writeFileSync(file, '{not json')
  assert.deepEqual(t.state().marks, {})
  writeFileSync(file, '["try"]')
  assert.deepEqual(t.state().marks, {})
  writeFileSync(file, JSON.stringify({ [id]: 'skip', ghost: 'try', [cat.items[1].id]: '<script>', __proto__: 'x' }))
  assert.deepEqual(t.state().marks, { [id]: 'skip' })
})

test('/api/trylist needs a key, returns the list with your marks, and saves a mark', async () => {
  const base = mkdtempSync(join(tmpdir(), 'try-hub-'))
  const auth = createAuth({ file: join(base, 'phones.json') })
  const key = auth.add('t').key
  const trylist = createTrylist({ file: join(base, 'marks.json'), catalogue: cat })
  const server = createHub({ config: normalizeConfig({ root: base, allow: ['loopback'] }), auth, trylist })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const call = (path, body, k) => fetch(`http://127.0.0.1:${server.address().port}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(k ? { Authorization: `Bearer ${k}` } : {}) }, body: JSON.stringify(body ?? {}) })
  try {
    assert.equal((await call('/api/trylist', {}, null)).status, 401)
    assert.equal((await call('/api/trylist/mark', { id: cat.items[0].id, mark: 'try' }, null)).status, 401)
    const d = await (await call('/api/trylist', {}, key)).json()
    assert.equal(d.items.length, cat.items.length)
    assert.deepEqual(d.marks, {})
    const id = d.items[2].id
    const m = await call('/api/trylist/mark', { id, mark: 'skip' }, key)
    assert.equal(m.status, 200)
    assert.deepEqual((await m.json()).marks, { [id]: 'skip' })
    assert.deepEqual((await (await call('/api/trylist', {}, key)).json()).marks, { [id]: 'skip' })
    assert.equal((await call('/api/trylist/mark', { id: 'rm -rf', mark: 'try' }, key)).status, 400)
    assert.equal((await call('/api/trylist/mark', { id, mark: 'oops' }, key)).status, 400)
  } finally {
    server.close()
  }
})

test('docs/REPOS-TO-TRY.md is the same list as the page (run node bin/repos-md.mjs after editing the data)', () => {
  const file = readFileSync(new URL('../docs/REPOS-TO-TRY.md', import.meta.url), 'utf8')
  assert.equal(file, reposMarkdown(cat))
  for (const it of cat.items) assert.ok(file.includes(it.url), it.id)
})
