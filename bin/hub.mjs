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
import { existsSync } from 'node:fs'

const paths = dataPaths()
if (!existsSync(paths.config)) saveConfig(paths.config, {})
const config = loadConfig(paths.config)
const log = (line) => appendLog(paths.log, `${new Date().toISOString()} ${line}`)
const auth = createAuth({ file: paths.phones })
const selfDir = join(dirname(fileURLToPath(import.meta.url)), '..')
const services = createServices({ ports: { ...config.servicePorts, hub: config.port } })
const server = createHub({ config, auth, services, log, selfDir })
server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') process.exit(0)
  log(`server error: ${err.message}\n`)
  process.exit(1)
})
server.listen(config.port, '0.0.0.0', () => log(`ready on port ${config.port}, projects in ${config.root}\n`))
