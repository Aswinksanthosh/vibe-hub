#!/usr/bin/env node
// Starts vibe-hub. Exit 0 = another copy already runs (stop); 75 = restart now (after it updated itself).
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createAuth } from '../src/auth.mjs'
import { loadConfig, saveConfig } from '../src/config.mjs'
import { appendLog } from '../src/fsutil.mjs'
import { dataPaths } from '../src/paths.mjs'
import { createHub } from '../src/server.mjs'
import { createServices } from '../src/services.mjs'
import { DEFAULT_HOSTS, createVibe } from '../src/vibe.mjs'
import { existsSync } from 'node:fs'

const paths = dataPaths()
if (!existsSync(paths.config)) saveConfig(paths.config, {})
const config = loadConfig(paths.config)
const log = (line) => appendLog(paths.log, `${new Date().toISOString()} ${line}`)
const auth = createAuth({ file: paths.phones })
const selfDir = join(dirname(fileURLToPath(import.meta.url)), '..')
const vibeDir = config.vibeEdit || join(config.root, 'vibe-edit')
const python = process.platform === 'win32' ? join(vibeDir, '.venv', 'Scripts', 'python.exe') : 'python3'
const vibe = createVibe({ dir: vibeDir, command: [python, join(vibeDir, 'vibe.py')], hosts: config.videoHosts.length ? config.videoHosts : DEFAULT_HOSTS })
const services = createServices({ ports: { ...config.servicePorts, hub: config.port } })
const server = createHub({ config, auth, vibe, services, log, selfDir })
server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') process.exit(0)
  log(`server error: ${err.message}\n`)
  process.exit(1)
})
server.listen(config.port, '0.0.0.0', () => log(`ready on port ${config.port}, projects in ${config.root}\n`))
