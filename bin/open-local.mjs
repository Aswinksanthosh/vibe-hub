#!/usr/bin/env node
// Opens vibe-hub in THIS laptop's browser (no QR code, no copying a link). Open-Hub.cmd runs this.
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { createAuth } from '../src/auth.mjs'
import { loadConfig } from '../src/config.mjs'
import { localLink } from '../src/local.mjs'
import { dataPaths } from '../src/paths.mjs'

const paths = dataPaths()
const config = existsSync(paths.config) ? loadConfig(paths.config) : { port: 8800 }
const port = config.port ?? 8800

const up = await fetch(`http://127.0.0.1:${port}/health`, { signal: AbortSignal.timeout(2500) }).then((r) => r.ok, () => false)
if (!up) {
  console.log('\n  vibe-hub is not running on this laptop yet.')
  console.log('  Run Install.cmd once (it starts by itself at every sign-in), or start it now with:  node bin\\hub.mjs\n')
  process.exit(1)
}
const url = localLink(createAuth({ file: paths.phones }), port)
if (process.platform === 'win32') {
  execFile('cmd.exe', ['/c', 'start', '', url], { windowsHide: true }, () => {})
  console.log('\n  Opened vibe-hub in your browser. (This laptop now has its own key; forget it any time in Settings, Phones.)\n')
} else {
  // Linux (Bazzite): xdg-open opens the laptop's default browser; the address is also printed in case that fails.
  execFile(process.platform === 'darwin' ? 'open' : 'xdg-open', [url], () => {})
  console.log(`\n  Opening vibe-hub in your browser. If nothing opens, use this address on this computer:\n  ${url}\n`)
}
