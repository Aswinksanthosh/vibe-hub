import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, before, describe, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { createAuth } from '../src/auth.mjs'
import { normalizeConfig } from '../src/config.mjs'
import { createHub } from '../src/server.mjs'

const WEB = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'web')
const html = readFileSync(join(WEB, 'index.html'), 'utf8')
const jsFiles = readdirSync(WEB).filter((f) => f.endsWith('.js'))

describe('the page', () => {
  let server, port
  before(async () => {
    const dir = mkdtempSync(join(tmpdir(), 'page-'))
    server = createHub({ config: normalizeConfig({ root: dir, allow: ['loopback'] }), auth: createAuth({ file: join(dir, 'p.json') }) })
    await new Promise((r) => server.listen(0, '127.0.0.1', r))
    port = server.address().port
  })
  after(() => server.close())

  test('every script and style the page names is served, and the page has no inline code', async () => {
    const files = [...html.matchAll(/(?:src|href)="([\w.-]+\.(?:js|css))"/g)].map((m) => m[1])
    assert.ok(files.includes('pc.js') && files.includes('pc.css') && files.includes('theme.css'))
    for (const f of files) assert.equal((await fetch(`http://127.0.0.1:${port}/${f}`)).status, 200, f)
    assert.ok(!/<script>|onclick=|style=/.test(html))
  })
  test('every script is valid JavaScript', () => {
    for (const f of jsFiles) execFileSync(process.execPath, ['--check', join(WEB, f)])
  })
  test('every element the scripts look up by id exists in the page (the PC controls\' own ids carry the pc- prefix)', () => {
    const ids = new Set([...html.matchAll(/\bid="([\w-]+)"/g)].map((m) => m[1]))
    const missing = []
    for (const f of jsFiles) {
      const src = readFileSync(join(WEB, f), 'utf8')
      const pcFile = f.startsWith('pc')
      // dynamic elements the scripts create themselves are looked up by id too; those are listed here
      const MADE = new Set(['pc-app'])
      for (const m of src.matchAll(/\$\('([\w-]+)'\)/g)) {
        const id = pcFile ? `pc-${m[1]}` : m[1]
        if (!ids.has(id) && !MADE.has(id)) missing.push(`${f}: ${id}`)
      }
    }
    assert.deepEqual(missing, [])
  })
  test('the ONE bottom bar (Code, PC, Board, Away, Settings) and the parts of the Code page match their panels', () => {
    assert.doesNotMatch(html, /data-app=/, 'there is no top program menu any more')
    assert.match(html, /<body class="with-bottom">/, 'the bottom bar is always shown')
    for (const t of ['code', 'pc', 'board', 'away', 'settings']) {
      assert.match(html, new RegExp(`data-tab="${t}"`))
      assert.match(html, new RegExp(`id="tab-${t}"`))
    }
    assert.match(html, /id="tab-pc"/)
    assert.match(html, /id="tab-board"/)
    assert.match(html, /id="hstat"/, 'the thin row with battery and power mode is on every page')
    assert.doesNotMatch(html, /data-tab="home"|id="tab-home"/, 'there is no Home page any more')
    assert.match(html, /id="hconsole"/, 'the Console is a fold in Settings')
    assert.match(html, /id="sub-console"/)
    for (const s of ['projects', 'services']) {
      assert.match(html, new RegExp(`data-sub="${s}"`))
      assert.match(html, new RegExp(`id="sub-${s}"`))
    }
  })
  test('the Board has only the To do and Repos to try tabs (no Recommendation, no intro)', () => {
    assert.match(html, /data-pm="todo"/)
    assert.match(html, /data-pm="repos"/)
    assert.doesNotMatch(html, /data-pm="rec"|id="pm-rec"|intro-card|intro-copy/)
  })
  test('the Console has a Clear button that empties the command box and the output', () => {
    assert.match(html, /<button id="cclear" type="button">Clear<\/button>/)
    const js = readFileSync(join(WEB, 'console.js'), 'utf8')
    const fn = js.match(/function clearConsole\(\) \{([\s\S]*?)\n\}/)[1]
    assert.match(fn, /\$\('ccmd'\)\.value = ''/)
    assert.match(fn, /cOut\.textContent = ''/)
    assert.match(fn, /\$\('ccmd'\)\.focus\(\)/)
    assert.doesNotMatch(fn, /kill|shellApi/) // Clear never stops a running command
    assert.match(js, /\$\('cclear'\)\.addEventListener\('click', clearConsole\)/)
  })
  test('the page may show Vibe Edit in a frame (its port only) and may not be framed itself', async () => {
    const res = await fetch(`http://127.0.0.1:${port}/`)
    const csp = res.headers.get('content-security-policy')
    assert.match(csp, /frame-src 'self' http:\/\/\*:8802(;|$)/)
    assert.match(csp, /frame-ancestors 'none'/)
  })
})
