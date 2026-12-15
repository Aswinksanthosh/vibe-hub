import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, describe, test } from 'node:test'
import { createAuth } from '../src/auth.mjs'
import { ago, buildBoard, bulletsUnder, esc, gitActivity, isOld, laneFor, loadNotes, parseTable, render, safeName, weekBuckets } from '../src/board.mjs'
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
    for (const lane of ['Idea (1)', 'Building (1)', 'Working (2)', 'Unsorted (1)']) assert.ok(html.includes(lane), lane)
    assert.ok(html.includes('Show old projects (1)'), 'the parked project is folded away, not a column')
    assert.ok(!html.includes('Parked ('), 'there is no Parked column any more')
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

// ---- activity bars and old projects ----
const NOW = Date.parse('2026-01-02T03:04:00Z')
const SEC = NOW / 1000
const DAYS = (n) => SEC - n * 86400

test('weekBuckets counts changes per week, oldest first, and ignores older ones', () => {
  const w = weekBuckets([DAYS(0), DAYS(1), DAYS(8), DAYS(8), DAYS(8), DAYS(55), DAYS(56), DAYS(400)], SEC)
  assert.equal(w.length, 8)
  assert.equal(w[7], 2, 'this week')
  assert.equal(w[6], 3, 'last week')
  assert.equal(w[0], 1, 'seven weeks ago (day 55)')
  assert.equal(w.reduce((a, b) => a + b, 0), 6, 'day 56 and day 400 are outside the 8 weeks')
})

test('isOld: parked, or no change for 60 days; no Git data alone never hides a project', () => {
  assert.equal(isOld({ lane: 'Parked', act: null }, NOW), true)
  assert.equal(isOld({ lane: 'Working', act: { weeks: [], last: DAYS(61) } }, NOW), true)
  assert.equal(isOld({ lane: 'Working', act: { weeks: [], last: DAYS(59) } }, NOW), false)
  assert.equal(isOld({ lane: 'Building', act: null }, NOW), false, 'a repo that is not on this laptop stays visible')
  assert.equal(isOld({ lane: 'Idea', act: { weeks: [], last: 0 } }, NOW), false)
})

test('ago says it in plain words', () => {
  assert.equal(ago(DAYS(0), NOW), 'today')
  assert.equal(ago(DAYS(1), NOW), 'yesterday')
  assert.equal(ago(DAYS(5), NOW), '5 days ago')
  assert.equal(ago(DAYS(30), NOW), '4 weeks ago')
  assert.equal(ago(DAYS(200), NOW), '6 months ago')
  assert.equal(ago(0, NOW), 'no changes yet')
})

test('the page draws one bar chart per active project, folds old ones away and escapes names', () => {
  const act = (weeks, last) => ({ weeks, last })
  const rows = [
    { project: 'Live <i>One</i>', lane: 'Working', status: '[working] fine', repo: 'a', lately: [], next: [], act: act([0, 0, 1, 0, 2, 0, 3, 4], DAYS(1)) },
    { project: 'Quiet', lane: 'Working', status: 'quiet', repo: 'b', lately: [], next: [], act: act([0, 0, 0, 0, 0, 0, 0, 0], DAYS(90)) },
    { project: 'Shelved', lane: 'Parked', status: 'parked', repo: 'c', lately: [], next: [], act: null },
  ]
  const html = render({ rows, openItems: [], owner: '', generated: 'x', now: NOW })
  assert.equal((html.match(/<svg /g) || []).length, 1, 'only the active project has a chart')
  assert.ok(html.includes('10</strong> changes in 8 weeks'))
  assert.ok(html.includes('last change yesterday'))
  assert.ok(html.includes('Show old projects (2)'))
  assert.ok(html.includes('<details'), 'old projects sit in a closed list')
  assert.ok(!html.includes('<details open'))
  assert.ok(!html.includes('<i>One</i>'), 'a name must not become markup')
  assert.ok(html.includes('1 active projects') || html.includes('1 active'), 'the summary line counts the active ones')
  assert.ok(!/<script\b/i.test(html), 'still no scripts')
  assert.ok(html.includes("default-src 'none'"))
  assert.ok(html.includes('aria-label="Changes per week, oldest to newest: 0, 0, 1, 0, 2, 0, 3, 4"'), 'the numbers come only from our own counting')
})

test('buildBoard takes the activity from the injected reader and hides old projects', () => {
  const dir = mkdtempSync(join(tmpdir(), 'board-act-'))
  mkdirSync(join(dir, 'vault-01'))
  mkdirSync(join(dir, 'repos'))
  writeFileSync(join(dir, 'vault-01', 'projects.md'), '| Project | Repo | Status |\n|---|---|---|\n| Fresh | fresh | [working] ok |\n| Stale | stale | [working] ok |\n| Shelf | shelf | [parked] later |\n')
  const asked = []
  const activity = (d) => { asked.push(d); return d.endsWith('stale') ? { weeks: Array(8).fill(0), last: DAYS(90) } : { weeks: [1, 0, 0, 0, 0, 0, 0, 2], last: DAYS(2) } }
  const r = buildBoard({ vaultDir: join(dir, 'vault-01'), reposDir: join(dir, 'repos'), now: new Date(NOW), activity })
  assert.ok(r.html.includes('Show old projects (2)'))
  assert.ok(r.html.includes('3</strong> changes in 8 weeks'))
  assert.equal(asked.length, 2, 'a parked project does not even run git')
  rmSync(dir, { recursive: true, force: true })
})

test('gitActivity reads a real repository, and returns null for a folder without history', () => {
  const dir = mkdtempSync(join(tmpdir(), 'board-git-'))
  try {
    assert.equal(gitActivity(dir, NOW), null)
    const git = (...a) => execFileSync('git', ['-C', dir, ...a], { stdio: 'ignore', env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' } })
    git('init', '-q')
    writeFileSync(join(dir, 'f.txt'), '1')
    git('add', '.')
    git('-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'one')
    const a = gitActivity(dir, Date.now())
    assert.ok(a, 'a repository gives data')
    assert.equal(a.weeks.length, 8)
    assert.equal(a.weeks[7], 1, 'the commit just made counts in the current week')
    assert.ok(a.last > 0)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
