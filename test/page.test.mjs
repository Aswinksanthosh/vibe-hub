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
    assert.ok(files.includes('pc-common.js') && files.includes('pc.css') && files.includes('theme.css'))
    assert.ok(!files.some((f) => ['pc.js', 'pc-settings.js', 'lpc.js'].includes(f)), 'the Remote PC screens are gone (they live in the RemotePc repository)')
    for (const f of files) assert.equal((await fetch(`http://127.0.0.1:${port}/${f}`)).status, 200, f)
    assert.ok(!/<script>|onclick=|style=/.test(html))
  })
  test('every script is valid JavaScript', () => {
    for (const f of jsFiles) execFileSync(process.execPath, ['--check', join(WEB, f)])
  })
  test('every element the scripts look up by id exists in the page (the PC controls\' own ids carry the pc- prefix)', () => {
    const ids = new Set([...html.matchAll(/\bid="([\w-]+)"/g)].map((m) => m[1]))
    const mindHtml = readFileSync(join(WEB, 'mind.html'), 'utf8')
    const mindIds = new Set([...mindHtml.matchAll(/\bid="([\w-]+)"/g)].map((m) => m[1]))
    const missing = []
    for (const f of jsFiles) {
      const src = readFileSync(join(WEB, f), 'utf8')
      const pcFile = f.startsWith('pc')
      const pool = f === 'mind.js' ? mindIds : ids
      // dynamic elements the scripts create themselves are looked up by id too; those are listed here
      const MADE = new Set(['pc-app'])
      for (const m of src.matchAll(/\$\('([\w-]+)'\)/g)) {
        const id = pcFile ? `pc-${m[1]}` : m[1]
        if (!pool.has(id) && !MADE.has(id)) missing.push(`${f}: ${id}`)
      }
    }
    assert.deepEqual(missing, [])
  })
  test('the bottom bar has three tabs (Code, Gaming, Reference), each with its own row of small tabs, and every small tab has a panel', () => {
    assert.doesNotMatch(html, /data-app=/, 'there is no top program menu any more')
    assert.match(html, /<body class="with-bottom">/, 'the bottom bar is always shown')
    for (const t of ['code', 'gaming', 'reference']) {
      assert.match(html, new RegExp(`data-tab="${t}"`))
      assert.match(html, new RegExp(`data-for="${t}"`))
    }
    assert.doesNotMatch(html, /data-tab="(pc|record|away|settings|home)"/, 'the old bottom tabs are gone (no Remote PC tab)')
    assert.match(html, /id="hstat"/, 'the thin row with battery and power mode is on every page')
    const subs = {
      code: ['console', 'projects', 'services', 'setup'],
      gaming: ['record', 'power', 'away', 'nvidia', 'startup'],
      reference: ['tasks', 'links', 'repos', 'try', 'mind'],
    }
    for (const [tab, list] of Object.entries(subs)) {
      for (const sub of list) {
        assert.match(html, new RegExp(`data-sub="${tab}/${sub}"`))
        assert.match(html, new RegExp(`data-view="${tab}/${sub}"`))
      }
    }
    assert.match(html, /id="hconsole"/)
    assert.match(html, /id="sub-console"/)
    for (const s of ['projects', 'services']) assert.match(html, new RegExp(`id="sub-${s}"`))
    // every id the page's scripts use still exists once
    for (const id of ['recbox', 'hpower', 'hgame', 'hstart', 'hme', 'hdev', 'hprog', 'bootcard', 'acontrols', 'agpubtn', 'reflinks', 'reftasks', 'refrepos', 'trybox']) {
      assert.equal(html.split(`id="${id}"`).length - 1, 1, `${id} appears once`)
    }
  })
  test('the Record tab replaces the Board: no Board, no Project Manager lists', () => {
    assert.match(html, /id="recbox"/)
    assert.match(html, /src="record\.js"/)
    assert.doesNotMatch(html, /data-tab="board"|id="tab-board"|data-pm=|lists\.js|pm\.js/)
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

describe('the Remote PC button in the bottom bar', () => {
  test('is one hidden link with no address in the page; the address comes from links.md in the vault', () => {
    assert.equal((html.match(/id="remotetab"/g) || []).length, 1)
    assert.match(html, /<a id="remotetab"[^>]*\bhidden\b[^>]*rel="noopener noreferrer"/)
    assert.doesNotMatch(html.match(/<a id="remotetab"[^>]*>/)[0], /href=/)
    const ref = readFileSync(join(WEB, 'reference.js'), 'utf8')
    assert.match(ref, /remote\\s\*pc/i)
    assert.doesNotMatch(ref + html, /\b100\.\d+\.\d+\.\d+\b|[?&]k=[A-Za-z0-9_-]{16,}/)
  })
})
