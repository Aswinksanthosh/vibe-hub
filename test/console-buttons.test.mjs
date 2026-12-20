import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const web = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'web')
const html = readFileSync(join(web, 'index.html'), 'utf8')
const js = readFileSync(join(web, 'console.js'), 'utf8')

test('the Console has the two one-tap buttons', () => {
  assert.match(html, /id="cpaste"[^>]*>Paste, run and copy</)
  assert.match(html, /id="cgetclip"[^>]*>Laptop clipboard to phone</)
})

test('Paste, run and copy: reads the phone clipboard when allowed, else runs as soon as you paste, and copies the result', () => {
  assert.ok(js.includes('navigator.clipboard.readText'))
  assert.ok(js.includes("addEventListener('paste'"))
  assert.ok(js.includes('cForceCopy') && js.includes("$('cauto').checked || cForceCopy"))
  // a normal Run or Enter never inherits the auto-copy / auto-run of the paste button
  assert.ok(/cForceCopy = false\n\s+cPasteArmed = false\n\s+run\(\)/.test(js))
})

test('Laptop clipboard to phone: text only, through the same pairing-key route, copied with the page copy helper', () => {
  assert.ok(js.includes("api('/api/pc/clipboard', {})") && js.includes('copyText(j.text)') && js.includes('Tap to copy'))
})
