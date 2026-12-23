import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { NAMES } from '../src/pc/linux-actions.mjs'

const WEB = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'web')
const js = readFileSync(join(WEB, 'controls.js'), 'utf8')
const html = readFileSync(join(WEB, 'index.html'), 'utf8')

test('every action word the Controls tab sends is one the Bazzite engine knows', () => {
  const used = new Set([...js.matchAll(/ctl(?:Do|Sure)\([^'"]*?(?:'([a-z_]+)')/g)].map((m) => m[1]))
  for (const m of js.matchAll(/ctlSure\('[^']*', '([a-z_]+)'\)/g)) used.add(m[1])
  assert.ok(used.size >= 15, `found only ${used.size} action words`)
  for (const a of used) assert.ok(NAMES.includes(a), `${a} is not in the engine's NAMES`)
})

test('the Controls tab puts text in with textContent only and has its page parts once', () => {
  assert.doesNotMatch(js, /innerHTML|outerHTML|insertAdjacentHTML|eval\(|new Function/)
  assert.equal((html.match(/id="ctlbox"/g) || []).length, 1)
  assert.equal((html.match(/data-view="gaming\/controls"/g) || []).length, 1)
  assert.equal((html.match(/data-sub="gaming\/controls"/g) || []).length, 1)
  assert.equal((html.match(/src="controls\.js"/g) || []).length, 1)
})

test('the page sends no shell text: the only free text is the clipboard text, sent to the clipboard route', () => {
  assert.doesNotMatch(js, /\/api\/console|exec|shell/i)
  assert.equal([...js.matchAll(/'\/api\/clipboard'/g)].length, 2)
})
