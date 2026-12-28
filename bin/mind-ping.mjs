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
import { existsSync } from 'node:fs'
import { createAuth } from '../src/auth.mjs'
import { loadConfig } from '../src/config.mjs'
import { localLink } from '../src/local.mjs'
import { dataPaths } from '../src/paths.mjs'

const [cmd, a1 = '', a2 = ''] = process.argv.slice(2)
if (!cmd) {
  console.error('Usage: node bin/mind-ping.mjs <phase|add|sub|reorder|complete|delete|celebrate> [args...]')
  process.exit(2)
}

const paths = dataPaths()
const config = existsSync(paths.config) ? loadConfig(paths.config) : { port: 8800 }
const port = config.port ?? 8800
const url = new URL(localLink(createAuth({ file: paths.phones }), port))
const key = url.searchParams.get('k') || ''

let path = '/api/mind/state'
let body = {}
if (cmd === 'phase') {
  body = { phase: a1, ...(a2 ? { headline: a2 } : {}) }
} else if (cmd === 'celebrate') {
  body = { celebrate: true, ...(a1 ? { celebrateTitle: a1 } : {}) }
} else if (cmd === 'add') {
  path = '/api/mind/task'
  body = { op: 'add', title: a1, ...(a2 ? { priority: Number(a2) } : {}) }
} else if (cmd === 'sub' || cmd === 'complete' || cmd === 'delete' || cmd === 'pin' || cmd === 'activate') {
  path = '/api/mind/task'
  body = { op: cmd, ...(a1 ? { id: a1 } : {}) }
} else if (cmd === 'reorder') {
  path = '/api/mind/task'
  body = { op: 'reorder', id: a1, ...(a2 ? { priority: Number(a2) } : {}) }
} else {
  console.error(`Unknown command: ${cmd}`)
  process.exit(2)
}

try {
  const res = await fetch(`http://127.0.0.1:${port}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(2500),
  })
  if (!res.ok) process.exit(1)
} catch {
  // Vibe Hub not running locally: exit quietly so coding never blocks.
  process.exit(0)
}
