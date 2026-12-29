#!/usr/bin/env node
// Local <10ms helper for Antigravity Desktop / Claude Code to drive Vibe Hub's Live AI Mind (/mind).
// Reads this laptop's own local pairing key silently (never prints keys).
// Usage:
//   node bin/mind-ping.mjs phase thinking|coding|testing|melting|idle|complete [headline]
//   node bin/mind-ping.mjs add "<title>" [priority]
//   node bin/mind-ping.mjs sub <id>
//   node bin/mind-ping.mjs reorder <id> [priority]
//   node bin/mind-ping.mjs complete [id]
//   node bin/mind-ping.mjs delete <id>
//   node bin/mind-ping.mjs celebrate [title]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { createAuth } from '../src/auth.mjs'
import { loadConfig } from '../src/config.mjs'
import { dataPaths } from '../src/paths.mjs'

const PING_LABEL = 'AI Mind (local)'

const rawArgs = process.argv.slice(2)
const isHook = rawArgs.includes('--hook')
let [cmd, a1 = '', a2 = ''] = rawArgs.filter((a) => a !== '--hook')

if (isHook) {
  try {
    const raw = readFileSync(0, 'utf8').trim()
    if (raw) {
      const ev = JSON.parse(raw)
      const tc = ev.toolCall || {}
      const tool = tc.name || ev.tool_name || ev.toolName || ''
      const inp = tc.args || ev.tool_input || ev.toolInput || ev.input || {}
      const evName = ev.hookEventName || ''
      if (tool) {
        const p = inp.Path || inp.path || inp.TargetFile || inp.AbsolutePath || ''
        const file = p ? basename(String(p)) : ''
        if (/edit|write|replace/i.test(tool)) {
          a1 = 'coding'
          a2 = file ? `Editing ${file}` : `Editing code (${tool})`
        } else if (/run_command|bash|shell/i.test(tool)) {
          a1 = 'testing'
          const sum = inp.toolSummary || (inp.CommandLine ? String(inp.CommandLine).slice(0, 48) : '')
          a2 = sum ? `Running: ${sum}` : 'Running command'
        } else if (/read_file|view_file/i.test(tool)) {
          a1 = 'thinking'
          a2 = file ? `Reading ${file}` : 'Reading files'
        } else if (/search_web/i.test(tool)) {
          a1 = 'thinking'
          a2 = inp.query ? `Searching: ${String(inp.query).slice(0, 44)}` : 'Searching web'
        } else {
          a1 = 'thinking'
          a2 = `Using ${tool}`
        }
      } else if (evName === 'Stop' || a1 === 'idle') {
        a1 = 'idle'
        a2 = 'Finished — ready'
      } else {
        a1 = 'thinking'
        let msg = String(ev.lastUserInput || ev.prompt || ev.user_message || ev.message || '')
        const voiceMatches = [...msg.matchAll(/user:\s*"([^"]+)"/g)]
        if (voiceMatches.length) msg = voiceMatches[voiceMatches.length - 1][1]
        msg = msg.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
        a2 = msg ? `Thinking: ${msg.slice(0, 52)}` : 'Thinking...'
      }
    }
  } catch {
    // ignore malformed stdin
  }
}
if (!cmd) {
  if (isHook) { console.log('{}'); process.exit(0) }
  console.error('Usage: node bin/mind-ping.mjs <phase|add|sub|reorder|complete|delete|celebrate|sync> [args...]')
  process.exit(2)
}

const paths = dataPaths()
const config = existsSync(paths.config) ? loadConfig(paths.config) : { port: 8800 }
const port = config.port ?? 8800
const keyFile = join(paths.dir, 'mind-ping.key')

function mintPingKey() {
  const auth = createAuth({ file: paths.phones })
  for (const phone of auth.list()) if (phone.label === PING_LABEL) auth.forget(phone.id)
  const { key } = auth.add(PING_LABEL)
  try {
    mkdirSync(paths.dir, { recursive: true })
    writeFileSync(keyFile, key, { mode: 0o600 })
  } catch {
    // best effort cache
  }
  return key
}

function getPingKey() {
  try {
    if (existsSync(keyFile)) {
      const saved = readFileSync(keyFile, 'utf8').trim()
      if (saved) return saved
    }
  } catch {
    // fall through to mint
  }
  return mintPingKey()
}

let key = getPingKey()

let path = '/api/mind/state'
let body = {}
if (cmd === 'phase') {
  body = { phase: a1, ...(a2 ? { headline: a2 } : {}) }
} else if (cmd === 'celebrate') {
  body = { celebrate: true, ...(a1 ? { celebrateTitle: a1 } : {}) }
} else if (cmd === 'show-todo' || cmd === 'hide-todo') {
  body = { showTodo: cmd === 'show-todo' }
} else if (cmd === 'canvas') {
  const parsed = a1 ? JSON.parse(a1) : null
  body = { canvas: parsed, ...(parsed?.status === 'done' ? { phase: 'complete', headline: 'Done' } : { phase: 'thinking', headline: parsed?.title || 'Thinking...', tab: 'reference/mind' }) }
} else if (cmd === 'canvas-clear') {
  body = { canvas: null, phase: 'idle', headline: 'Ready' }
} else if (cmd === 'add') {
  path = '/api/mind/task'
  body = { op: 'add', title: a1, ...(a2 ? { priority: Number(a2) } : {}) }
} else if (cmd === 'sub' || cmd === 'complete' || cmd === 'delete' || cmd === 'pin' || cmd === 'activate' || cmd === 'sync') {
  path = '/api/mind/task'
  body = { op: cmd, ...(a1 ? { id: a1 } : {}) }
} else if (cmd === 'reorder') {
  path = '/api/mind/task'
  body = { op: 'reorder', id: a1, ...(a2 ? { priority: Number(a2) } : {}) }
} else {
  console.error(`Unknown command: ${cmd}`)
  process.exit(2)
}

async function send(authKey) {
  return fetch(`http://127.0.0.1:${port}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authKey}` },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(2500),
  })
}

try {
  let res = await send(key)
  if (res.status === 401) {
    key = mintPingKey()
    res = await send(key)
  }
  if (isHook) {
    console.log('{}')
    process.exit(0)
  }
  if (!res.ok) process.exit(1)
} catch {
  // Vibe Hub not running locally: exit quietly so coding never blocks.
  if (isHook) console.log('{}')
  process.exit(0)
}
