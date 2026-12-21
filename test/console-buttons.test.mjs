import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const web = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'web')
const html = readFileSync(join(web, 'index.html'), 'utf8')
const js = readFileSync(join(web, 'console.js'), 'utf8')
const pcjs = readFileSync(join(web, 'pc.js'), 'utf8')

test('the Console has only one clipboard button and no paste button', () => {
  assert.match(html, /id="cgetclip"[^>]*>Get PC clipboard and copy</)
  assert.ok(!html.includes('id="cpaste"') && !js.includes('cForceCopy') && !js.includes('cPasteArmed'))
})

test('Get PC clipboard and copy: text only, same route and same copy helper as the Remote PC page', () => {
  assert.ok(js.includes("api('/api/pc/clipboard', {})") && js.includes('window.PCK.copyText(j.text)'))
})

test('the clipboard goes both ways in the Console: send to the laptop, get from the laptop', () => {
  assert.match(html, /id="csendclip"/)
  assert.ok(js.includes("api('/api/pc/clipboard', { text: v })"))
})

test('the Remote PC tab has a command box that uses the Console engine (same routes, never admin)', () => {
  assert.ok(pcjs.includes('function commandBox()') && pcjs.includes("api('/api/shell/start', { command, project: proj.value })"))
  assert.ok(pcjs.includes("'cmd-auto'") && pcjs.includes('autocopy'), 'the command box has the automatic-copy tick')
  assert.ok(pcjs.includes("api('/api/shell/job'") && !pcjs.includes('/api/admin/shell'))
})
