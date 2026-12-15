import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, describe, test } from 'node:test'
import { createAuth } from '../src/auth.mjs'
import { buildBoard, bulletsUnder, esc, laneFor, loadNotes, parseTable, safeName } from '../src/board.mjs'
import { normalizeConfig } from '../src/config.mjs'
import { createHub } from '../src/server.mjs'

const LIST = `# projects.md (pretend)

| Project | Repo | Type | Visibility | Status | Licence today | Move to Shield? | Backup |
|---|---|---|---|---|---|---|---|
| Demo Site | demo-site | static site | public | live, used every week | MIT | yes | GitHub |
| Phone Remote | phone-remote | node tool | public | working; boot menu untested | check | yes | GitHub |
| Study Notes | study-notes | notes | private | first version, not verified yet | none | optional | GitHub |
| Old Prototype | old-prototype | prototype | public | old, replaced by Demo Site | MIT | no | GitHub |
| Dream App | dream-app | python tool | private | [idea] only a sketch | none | optional | none yet |
| Strange <b>Name</b> | ../strange | static site | public | small demo | none | optional | GitHub |

## Open items
- Make a second copy of the private vault.
- Show the licence change to the owner first.
`

const DEMO = `# Demo Site: project memory

## Recent changes
- Added a dark mode.
- Fixed the phone layout on small screens.
- **Moved** the images into one folder.

## Next
- Add a contact page.

## Notes
- Not under a matching heading.
`

const REMOTE = `# Phone Remote

## Lately
1. Boot menu card added.

## Open problems
- <script>alert('not a real note')</script>
`

const FIXED = new Date('2026-01-02T03:04:00Z')

describe('the projects board: reading the files', () => {
  test('parseTable reads every row and header, and gives [] when there is no table', () => {
    const rows = parseTable(LIST)
    assert.equal(rows.length, 6)
    assert.equal(rows[0].project, 'Demo Site')
    assert.equal(rows[1]['licence today'], 'check')
    assert.deepEqual(parseTable('just text\n- a bullet'), [])
  })
  test('laneFor picks the earliest matching word, or a hand-written tag', () => {
    assert.equal(laneFor('live, used every week'), 'Working')
    assert.equal(laneFor('working; boot menu untested'), 'Working')
    assert.equal(laneFor('active'), 'Working')
    assert.equal(laneFor('first version, not verified yet'), 'Building')
    assert.equal(laneFor('v0.1.0 built, waiting for the repo'), 'Building')
    assert.equal(laneFor('old, replaced by something'), 'Parked')
    assert.equal(laneFor('[idea] only a sketch'), 'Idea')
    assert.equal(laneFor('small demo'), 'Unsorted')
    assert.equal(laneFor(''), 'Unsorted')
  })
  test('bulletsUnder reads bullets and numbered lines under the matching heading only', () => {
    assert.deepEqual(bulletsUnder(DEMO, /recent/i), ['Added a dark mode.', 'Fixed the phone layout on small screens.', 'Moved the images into one folder.'])
    assert.deepEqual(bulletsUnder(DEMO, /\bnext\b/i), ['Add a contact page.'])
    assert.deepEqual(bulletsUnder('# T\n- a\n- b\n- c\n- d\n- e', /t/i, 3), ['a', 'b', 'c'])
  })
  test('a repo name from the list can never point outside the projects folder', () => {
    for (const bad of ['../x', '..', '.', 'a/b', 'a\\b', '', 'x'.repeat(101)]) assert.equal(safeName(bad), false, bad)
    assert.equal(safeName('demo-site'), true)
    assert.deepEqual(loadNotes(tmpdir(), '../demo-site'), { lately: [], next: [] })
    assert.deepEqual(loadNotes(undefined, 'demo-site'), { lately: [], next: [] })
  })
  test('esc turns markup into text', () => {
    assert.equal(esc(`"'<>&`), '&quot;&#39;&lt;&gt;&amp;')
  })
})

describe('the projects board: the page, served by the hub', () => {
  let base, server, port, key
  before(async () => {
    base = mkdtempSync(join(tmpdir(), 'bd-'))
    mkdirSync(join(base, 'hub'))
    mkdirSync(join(base, 'vault-01'))
    writeFileSync(join(base, 'vault-01', 'projects.md'), LIST)
    mkdirSync(join(base, 'demo-site'))
    writeFileSync(join(base, 'demo-site', 'context.md'), DEMO)
    mkdirSync(join(base, 'phone-remote'))
    writeFileSync(join(base, 'phone-remote', 'context.md'), REMOTE)
    writeFileSync(join(base, 'outside.txt'), 'outside')
    const auth = createAuth({ file: join(base, 'p.json') })
    key = auth.add('t').key
    server = createHub({ config: normalizeConfig({ root: base, allow: ['loopback'] }), auth, selfDir: join(base, 'hub') })
    await new Promise((r) => server.listen(0, '127.0.0.1', r))
    port = server.address().port
  })
  after(() => server.close())
  const get = (path, headers = {}) => fetch(`http://127.0.0.1:${port}${path}`, { redirect: 'manual', headers })

  test('without the key nothing is served; with it the page appears, sets its own cookie and is never cached', async () => {
    assert.equal((await get('/board/')).status, 401)
    assert.equal((await get('/board/?k=' + 'x'.repeat(30))).status, 401, 'a wrong key')
    const r = await get(`/board/?k=${key}`)
    assert.equal(r.status, 200)
    assert.match(r.headers.get('content-type'), /text\/html/)
    assert.equal(r.headers.get('cache-control'), 'no-store')
    const cookie = /vhb=[^;]+/.exec(r.headers.get('set-cookie'))[0]
    assert.match(r.headers.get('set-cookie'), /Path=\/board; HttpOnly/)
    assert.equal((await get('/board/', { cookie })).status, 200)
    assert.equal((await get('/board/', { cookie: cookie.replace('vhb', 'vhd') })).status, 401, 'the diary cookie does not open it')
    assert.equal((await get(`/board?k=${key}`)).headers.get('location'), `/board/?k=${key}`, 'the slash is added and the key goes along')
  })
  test('it shows the lanes, the notes and the open items, and escapes everything from the files', async () => {
    const html = await (await get(`/board/?k=${key}`)).text()
    for (const lane of ['Idea (1)', 'Building (1)', 'Working (2)', 'Parked (1)', 'Unsorted (1)']) assert.ok(html.includes(lane), lane)
    assert.ok(html.includes('Added a dark mode.'))
    assert.ok(html.includes('Boot menu card added.'))
    assert.ok(html.includes('Make a second copy of the private vault.'))
    assert.ok(!html.includes('<script>alert'), 'a note must not become a script')
    assert.ok(html.includes('&lt;script&gt;alert'))
    assert.ok(!html.includes('<b>Name</b>'), 'a project name must not become markup')
    assert.ok(!/<script\b/i.test(html), 'the page has no scripts')
    assert.ok(html.includes("default-src 'none'"), 'the page may not fetch anything from outside')
    assert.ok(!html.includes('github.com'), 'no links without a GitHub user name')
  })
  test('it is built fresh every time, so a change in the files shows on the next open', async () => {
    writeFileSync(join(base, 'vault-01', 'projects.md'), LIST.replace('first version, not verified yet', 'live and used'))
    const html = await (await get(`/board/?k=${key}`)).text()
    assert.ok(html.includes('Working (3)'))
    assert.ok(html.includes('Building (0)'))
    writeFileSync(join(base, 'vault-01', 'projects.md'), LIST)
  })
  test('only the page itself is served: no other path, no way out of the folder', async () => {
    for (const bad of ['/board/other.html', '/board/..%2foutside.txt', '/board/.secret', '/board/css/a.css']) assert.equal((await get(bad, { cookie: `vhb=${key}` })).status, 404, bad)
  })
  test('the hub keeps working beside it', async () => {
    assert.equal((await get('/health')).status, 200)
  })
})

describe('the projects board: links and missing files', () => {
  const make = (files) => {
    const base = mkdtempSync(join(tmpdir(), 'bd2-'))
    mkdirSync(join(base, 'vault-01'))
    for (const [name, text] of Object.entries(files)) writeFileSync(join(base, 'vault-01', name), text)
    return base
  }
  test('GitHub links appear only for a valid user name and a safe repo name', () => {
    const base = make({ 'projects.md': LIST })
    const dir = join(base, 'vault-01')
    assert.ok(!buildBoard({ vaultDir: dir, reposDir: base, now: FIXED }).html.includes('github.com'))
    const ok = buildBoard({ vaultDir: dir, reposDir: base, owner: 'example-user', now: FIXED }).html
    assert.ok(ok.includes('https://github.com/example-user/demo-site'))
    assert.ok(!ok.includes('github.com/example-user/..'), 'the unsafe repo name gets no link')
    assert.ok(!buildBoard({ vaultDir: dir, reposDir: base, owner: 'x"><script>', now: FIXED }).html.includes('github.com'))
    assert.ok(ok.includes('built 2026-01-02 03:04 UTC'))
  })
  test('a missing vault, a missing list or an empty list gives a plain sentence that says what to fix', () => {
    assert.match(buildBoard({ vaultDir: join(tmpdir(), 'no-such-vault-folder'), reposDir: tmpdir() }).error, /vaultDir/)
    assert.match(buildBoard({ vaultDir: '', reposDir: tmpdir() }).error, /vaultDir/)
    const noList = make({})
    assert.match(buildBoard({ vaultDir: join(noList, 'vault-01'), reposDir: noList }).error, /projects\.md was not found/)
    const noTable = make({ 'projects.md': 'only words here' })
    assert.match(buildBoard({ vaultDir: join(noTable, 'vault-01'), reposDir: noTable }).error, /No project table/)
  })
  test('a huge list is cut at 200 projects', () => {
    const head = '| Project | Repo | Status |\n|---|---|---|\n'
    const base = make({ 'projects.md': head + Array.from({ length: 300 }, (_, i) => `| P${i} | p${i} | live |`).join('\n') })
    assert.equal(buildBoard({ vaultDir: join(base, 'vault-01'), reposDir: base }).rows.length, 200)
  })
  test('a very big context.md is skipped instead of read', () => {
    const base = make({ 'projects.md': LIST })
    mkdirSync(join(base, 'demo-site'))
    writeFileSync(join(base, 'demo-site', 'context.md'), '## Next\n' + '- x\n'.repeat(120_000))
    assert.deepEqual(loadNotes(base, 'demo-site'), { lately: [], next: [] })
  })
  test('the settings keep the vault folder and a valid GitHub name, and drop anything odd', () => {
    assert.equal(normalizeConfig({ vaultDir: 'D:\\vault' }).vaultDir, 'D:\\vault')
    assert.equal(normalizeConfig({ vaultDir: 5 }).vaultDir, '')
    assert.equal(normalizeConfig({ boardOwner: ' example-user ' }).boardOwner, 'example-user')
    assert.equal(normalizeConfig({ boardOwner: 'a b<script>' }).boardOwner, '')
  })
  test('a missing vault shows that sentence through the hub too', async () => {
    const lone = mkdtempSync(join(tmpdir(), 'bd3-'))
    mkdirSync(join(lone, 'hub'))
    const auth = createAuth({ file: join(lone, 'p.json') })
    const k = auth.add('t').key
    const hub = createHub({ config: normalizeConfig({ root: lone, allow: ['loopback'] }), auth, selfDir: join(lone, 'hub') })
    await new Promise((r) => hub.listen(0, '127.0.0.1', r))
    const res = await fetch(`http://127.0.0.1:${hub.address().port}/board/?k=${k}`)
    assert.equal(res.status, 404)
    assert.match(await res.text(), /vaultDir/)
    hub.close()
  })
})
