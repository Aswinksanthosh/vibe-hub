// Self-check for the playbook. Plain Node, no packages: `node playbook/check.mjs`
// Exit code 0 = fine. Prints one line per problem. The same check runs inside `node --test` (test/playbook.test.mjs).
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const REQUIRED = [
  'AGENTS.md', 'CLAUDE.md', 'GEMINI.md', 'context.md', 'docs/HUB-NOTES.md',
  'playbook/START.md', 'playbook/INTRO.md', 'playbook/DESIGN-STANDARD.md', 'playbook/BUILD-ROUTINE.md', 'playbook/VERSION', 'playbook/CHANGELOG.md', 'playbook/check.mjs',
  'playbook/interview/FLOW.md', 'playbook/interview/QUESTIONS.md', 'playbook/interview/BRIEF.template.md',
  'playbook/types/static-site.md', 'playbook/types/node-tool.md', 'playbook/types/python-tool.md', 'playbook/types/notes-guide.md',
  'playbook/templates/README.template.md', 'playbook/templates/context.template.md', 'playbook/templates/AGENTS.template.md',
  'playbook/templates/RESUME-WITHOUT-AI.template.md', 'playbook/templates/SECURITY.template.md', 'playbook/templates/HEALTH-CHECK.md',
  'playbook/templates/LICENSE.template.md', 'playbook/templates/gitignore.template', 'playbook/templates/gitattributes.template',
  'playbook/templates/tests.yml.template',
  'playbook/checklists/before-first-push.md', 'playbook/checklists/definition-of-done.md', 'playbook/checklists/bring-up-to-standard.md',
  'playbook/vault/PROTOCOL.md', 'playbook/vault/CONTEXT-PRIVATE.template.md', 'playbook/vault/projects.template.md',
]

// No personal data in the files an AI reads first (the playbook and the rule files).
const PATTERNS = [
  [/[\w.+-]+@[\w-]+\.[\w.-]+/, 'an email address'],
  [/\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/, 'an IP address'],
  [/\b[0-9A-Fa-f]{2}(:[0-9A-Fa-f]{2}){5}\b/, 'a MAC address'],
  [/C:\\Users\\[^\\{<]+\\/, 'a Windows user path'],
  [/\/home\/[a-z][\w-]*\//, 'a Linux home path'],
  [/gh[pousr]_[A-Za-z0-9]{20,}|AIza[0-9A-Za-z_-]{20,}|sk-[A-Za-z0-9]{20,}|-----BEGIN [A-Z ]*KEY-----/, 'a key or token'],
  [/\{[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\}/i, 'a boot or device ID'],
  [/Aswin|Santhosh/i, "the owner's name (use a {{PLACEHOLDER}})"],
]

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) walk(full, out)
    else out.push(full)
  }
  return out
}

/** Returns a list of plain sentences, one per problem (empty = fine). `root` is the repository folder. */
export function checkPlaybook(root) {
  const problems = []
  const bad = (msg) => problems.push(msg)
  const rel = (f) => relative(root, f).split('\\').join('/')
  const read = (p) => readFileSync(join(root, p), 'utf8')

  for (const f of REQUIRED) if (!existsSync(join(root, f))) bad(`missing file: ${f}`)
  if (problems.length) return problems // the rest needs these files

  // Short rule file; pointer files stay pointers; the entry page is linked
  const agents = read('AGENTS.md')
  if (agents.split('\n').length > 120) bad('AGENTS.md is longer than 120 lines: move detail into docs/HUB-NOTES.md or a checklist')
  if (!agents.includes('playbook/START.md')) bad('AGENTS.md must point to playbook/START.md')
  if (!agents.includes('playbook/INTRO.md')) bad('AGENTS.md must point to playbook/INTRO.md (the start-of-every-chat routine)')
  if (!/```text\n[^`]*\{\{HUB_URL\}\}[^`]*```/.test(read('playbook/INTRO.md'))) bad('playbook/INTRO.md needs the one line to paste (a ```text block with {{HUB_URL}})')
  for (const f of ['CLAUDE.md', 'GEMINI.md']) {
    const t = read(f)
    if (!/AGENTS\.md/.test(t) || t.split('\n').length > 10) bad(`${f} must only point to AGENTS.md`)
  }

  // The playbook files and the rule files an AI reads first
  // (the checker itself is left out: its own pattern list names the things it looks for)
  const watched = [...walk(join(root, 'playbook')), ...['AGENTS.md', 'CLAUDE.md', 'GEMINI.md', 'context.md'].map((f) => join(root, f))].filter((f) => rel(f) !== 'playbook/check.mjs')

  // Every playbook/docs path named in backticks must exist
  for (const f of watched.filter((x) => x.endsWith('.md'))) {
    for (const m of readFileSync(f, 'utf8').matchAll(/`([A-Za-z0-9_./-]+)`/g)) {
      const p = m[1]
      if ((p.startsWith('playbook/') || p.startsWith('docs/')) && !p.endsWith('/') && !existsSync(join(root, p))) bad(`${rel(f)} names a file that does not exist: ${p}`)
    }
  }

  // No personal data
  for (const f of watched) {
    if (/\.(png|jpg|gif)$/.test(f)) continue
    const t = readFileSync(f, 'utf8')
    for (const [re, what] of PATTERNS) if (re.test(t)) bad(`${rel(f)} contains ${what}`)
  }

  // Licence template and version
  const tpl = read('playbook/templates/LICENSE.template.md')
  if (!/Required Notice: Copyright \(c\) \{\{YEAR\}\} \{\{OWNER_NAME\}\}/.test(tpl) || !/PolyForm Shield License 1\.0\.0/.test(tpl)) {
    bad('playbook/templates/LICENSE.template.md must be PolyForm Shield 1.0.0 with a Required Notice line using {{YEAR}} and {{OWNER_NAME}}')
  }
  const version = read('playbook/VERSION').trim()
  if (!/^\d+\.\d+\.\d+$/.test(version)) bad('playbook/VERSION must look like 1.2.3')
  else if (!read('playbook/CHANGELOG.md').includes(version)) bad('playbook/CHANGELOG.md has no entry for the current version')
  return problems
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..')
  const problems = checkPlaybook(root)
  if (problems.length) {
    for (const p of problems) console.log(`PROBLEM: ${p}`)
    process.exit(1)
  }
  console.log('OK: the playbook is complete and holds no personal data')
}
