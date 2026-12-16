import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, test } from 'node:test'
import { createAuth } from '../src/auth.mjs'
import { normalizeConfig } from '../src/config.mjs'
import { buildIntro, introLine, originUrl, recentWork } from '../src/intro.mjs'
import { createHub } from '../src/server.mjs'

const tmp = (p) => mkdtempSync(join(tmpdir(), p))
const G = (dir, ...a) => execFileSync('git', ['-C', dir, '-c', 'user.name=T', '-c', 'user.email=t@example.invalid', ...a], { stdio: 'pipe' }).toString()
function repo(root, name, commits) {
  const d = join(root, name)
  mkdirSync(d, { recursive: true })
  G(d, 'init', '-q', '-b', 'main')
  commits.forEach(([subject, hoursAgo], i) => {
    writeFileSync(join(d, `f${i}.txt`), String(i))
    G(d, 'add', '-A')
    const when = new Date(Date.now() - hoursAgo * 3600e3).toISOString()
    execFileSync('git', ['-C', d, '-c', 'user.name=T', '-c', 'user.email=t@example.invalid', 'commit', '-q', '-m', subject], { env: { ...process.env, GIT_AUTHOR_DATE: when, GIT_COMMITTER_DATE: when }, stdio: 'pipe' })
  })
  return d
}
function withOrigin(dir, url) {
  mkdirSync(join(dir, '.git'), { recursive: true })
  writeFileSync(join(dir, '.git', 'config'), `[core]\n\tbare = false\n[remote "origin"]\n\turl = ${url}\n\tfetch = +refs/heads/*:refs/remotes/origin/*\n`)
}
const INTRO = 'x\n\n```text\nRead {{HUB_URL}} first.\n```\n'

describe('the intro for a new AI chat', () => {
  test('the GitHub address comes from the folder; tokens, other hosts and odd text never get through', () => {
    const d = tmp('in-')
    withOrigin(d, 'https://github.com/someone/vibe-hub.git')
    assert.equal(originUrl(d), 'https://github.com/someone/vibe-hub')
    withOrigin(d, 'https://user:SECRETTOKEN@github.com/someone/vibe-hub')
    assert.equal(originUrl(d), 'https://github.com/someone/vibe-hub')
    assert.ok(!originUrl(d).includes('SECRET'))
    withOrigin(d, 'git@github.com:someone/vibe-hub.git')
    assert.equal(originUrl(d), 'https://github.com/someone/vibe-hub')
    withOrigin(d, 'https://example.com/someone/vibe-hub.git')
    assert.equal(originUrl(d), '', 'only github.com')
    withOrigin(d, 'https://github.com/a/b" onclick="x')
    assert.equal(originUrl(d), '')
    assert.equal(originUrl(tmp('none-')), '', 'no git settings: nothing')
  })

  test('the line to paste is read from playbook/INTRO.md with the address filled in; a missing file gives a safe built-in line', () => {
    const d = tmp('il-')
    mkdirSync(join(d, 'playbook'))
    writeFileSync(join(d, 'playbook', 'INTRO.md'), INTRO)
    withOrigin(d, 'https://github.com/someone/vibe-hub')
    assert.equal(introLine(d), 'Read https://github.com/someone/vibe-hub first.')
    const noUrl = tmp('il2-')
    mkdirSync(join(noUrl, 'playbook'))
    writeFileSync(join(noUrl, 'playbook', 'INTRO.md'), INTRO)
    assert.match(introLine(noUrl), /Read the Vibe Hub repository on GitHub .* first\./)
    assert.match(introLine(tmp('il3-')), /playbook\/INTRO\.md/, 'built-in line')
  })

  test('the last 48 hours: newest first, old ones and the vault left out, a few per project, titles cleaned', async () => {
    const root = tmp('rw-')
    repo(root, 'alpha', [['old work', 100], ['alpha one', 30], ['alpha two', 5], ['alpha\tthree\u0007 with   spaces', 2], ['alpha four', 1], ['alpha five', 0.5]])
    repo(root, 'beta', [['beta only', 10]])
    repo(root, 'vault-01', [['private thing', 1]])
    const text = await recentWork({ root })
    const lines = text.split('\n')
    assert.match(lines[0], /last 48 hours/)
    assert.ok(!text.includes('old work'), 'older than 48 hours')
    assert.ok(!text.includes('private thing') && !text.includes('vault'), 'the vault is left out')
    assert.equal(lines.filter((l) => l.startsWith('- alpha:')).length, 4, 'a few per project')
    assert.ok(text.includes('alpha three with spaces'), 'control characters and extra spaces are cleaned')
    assert.ok(lines.indexOf('- alpha: alpha five') < lines.indexOf('- beta: beta only'), 'newest first')
    const none = await recentWork({ root: tmp('rw2-') })
    assert.match(none, /Nothing was committed/)
  })

  test('the total is capped and says how many more there are', async () => {
    const root = tmp('rw3-')
    for (let i = 0; i < 6; i++) repo(root, `p${i}`, [[`work ${i}a`, 3], [`work ${i}b`, 2], [`work ${i}c`, 1]])
    const lines = (await recentWork({ root, max: 5 })).split('\n')
    assert.equal(lines.length, 1 + 5 + 1)
    assert.match(lines.at(-1), /and \d+ more/)
  })

  test('buildIntro gives the line, the recent work and both together', async () => {
    const self = tmp('bi-')
    mkdirSync(join(self, 'playbook'))
    writeFileSync(join(self, 'playbook', 'INTRO.md'), INTRO)
    const root = tmp('bi2-')
    repo(root, 'gamma', [['gamma work', 1]])
    const r = await buildIntro({ selfDir: self, root })
    assert.match(r.line, /^Read /)
    assert.match(r.recent, /- gamma: gamma work/)
    assert.equal(r.text, `${r.line}\n\n${r.recent}`)
  })

  test('the route needs a paired phone and gives the text; the page has the card and the copy button', async () => {
    const dir = tmp('ir-')
    const root = join(dir, 'GitHub')
    mkdirSync(root)
    repo(root, 'delta', [['delta work', 1]])
    const self = join(root, 'delta')
    mkdirSync(join(self, 'playbook'), { recursive: true })
    writeFileSync(join(self, 'playbook', 'INTRO.md'), INTRO)
    const auth = createAuth({ file: join(dir, 'p.json') })
    const k = auth.add('x').key
    const s = createHub({ config: normalizeConfig({ root, allow: ['loopback'] }), auth, selfDir: self })
    await new Promise((r) => s.listen(0, '127.0.0.1', r))
    const base = `http://127.0.0.1:${s.address().port}`
    const post = (key) => fetch(`${base}/api/intro`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: `Bearer ${key}` } : {}) }, body: '{}' })
    assert.equal((await post('')).status, 401)
    const j = await (await post(k)).json()
    assert.match(j.line, /^Read /)
    assert.match(j.text, /delta: delta work/)
    const html = await (await fetch(`${base}/`)).text()
    assert.match(html, /id="intro-copy"/)
    assert.match(html, /id="intro-text"/)
    s.close()
  })
})
