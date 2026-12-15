import assert from 'node:assert/strict'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { describe, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { checkPlaybook } from '../playbook/check.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

/** A throwaway copy of just the files the check looks at. */
function copy() {
  const dir = mkdtempSync(join(tmpdir(), 'pb-'))
  for (const f of ['AGENTS.md', 'CLAUDE.md', 'GEMINI.md', 'context.md', 'docs', 'playbook']) cpSync(join(root, f), join(dir, f), { recursive: true })
  return dir
}

describe('the playbook (rules and templates for starting projects with any AI)', () => {
  test('is complete, linked, and holds no personal data', () => {
    assert.deepEqual(checkPlaybook(root), [])
  })
  test('catches a missing file, a pointer that grew, and a broken link', () => {
    const dir = copy()
    rmSync(join(dir, 'playbook', 'START.md'))
    assert.ok(checkPlaybook(dir).some((p) => /missing file: playbook\/START\.md/.test(p)))
    const dir2 = copy()
    writeFileSync(join(dir2, 'CLAUDE.md'), 'Read AGENTS.md.\n' + 'more rules\n'.repeat(20))
    assert.ok(checkPlaybook(dir2).some((p) => /CLAUDE\.md must only point/.test(p)))
    const dir3 = copy()
    writeFileSync(join(dir3, 'playbook', 'START.md'), readFileSync(join(dir3, 'playbook', 'START.md'), 'utf8') + '\nSee `playbook/types/nope.md`.\n')
    assert.ok(checkPlaybook(dir3).some((p) => /does not exist: playbook\/types\/nope\.md/.test(p)))
  })
  test('catches personal data in the playbook and in the rule file', () => {
    const dir = copy()
    writeFileSync(join(dir, 'playbook', 'types', 'node-tool.md'), 'contact: someone@example.com at 10.1.2.3, C:\\Users\\sam\\x\\ {1b4e28ba-2fa1-11d2-883f-b9a761bde3fb}\n')
    const got = checkPlaybook(dir).join('\n')
    assert.match(got, /node-tool\.md contains an email address/)
    assert.match(got, /node-tool\.md contains an IP address/)
    assert.match(got, /node-tool\.md contains a Windows user path/)
    assert.match(got, /node-tool\.md contains a boot or device ID/)
    const dir2 = copy()
    writeFileSync(join(dir2, 'AGENTS.md'), readFileSync(join(dir2, 'AGENTS.md'), 'utf8') + '\nOwner: Aswin\n')
    assert.match(checkPlaybook(dir2).join('\n'), /AGENTS\.md contains the owner's name/)
  })
  test('the rule file stays short and the licence template stays PolyForm Shield with placeholders', () => {
    const dir = copy()
    writeFileSync(join(dir, 'AGENTS.md'), readFileSync(join(dir, 'AGENTS.md'), 'utf8') + '\nx\n'.repeat(80))
    assert.ok(checkPlaybook(dir).some((p) => /AGENTS\.md is longer than 120 lines/.test(p)))
    const dir2 = copy()
    writeFileSync(join(dir2, 'playbook', 'templates', 'LICENSE.template.md'), 'MIT License\n')
    assert.ok(checkPlaybook(dir2).some((p) => /LICENSE\.template\.md must be PolyForm Shield/.test(p)))
  })
})
