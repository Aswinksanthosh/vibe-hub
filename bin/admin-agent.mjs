#!/usr/bin/env node
// The elevated admin helper (see admin/agent.mjs). Started at sign-in by the "VibeHubAdmin" scheduled task. Exit 0 = already running.
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { createAgent, createAgentServer } from '../admin/agent.mjs'
import { adminLog, pinFile } from '../admin/pin.mjs'
import { loadConfig } from '../src/config.mjs'
import { dataPaths } from '../src/paths.mjs'
import { createShell } from '../src/shell.mjs'

const config = loadConfig(dataPaths().config)
const logFile = adminLog()
const log = (line) => {
  try {
    mkdirSync(dirname(logFile), { recursive: true })
    appendFileSync(logFile, `${new Date().toISOString()} ${line}`)
  } catch {
    // logging must never stop the helper
  }
}
const readPin = () => {
  try {
    return JSON.parse(readFileSync(pinFile(), 'utf8'))
  } catch {
    return null
  }
}
const agent = createAgent({ readPin, shell: createShell({ defaultDir: process.env.SystemDrive ? `${process.env.SystemDrive}\\` : process.cwd(), maxRuntimeMs: 6 * 3_600_000 }), log })
const server = createAgentServer(agent)
server.on('error', (err) => process.exit(err.code === 'EADDRINUSE' ? 0 : 1))
server.listen(config.adminPort, '127.0.0.1', () => log(`admin helper ready on 127.0.0.1:${config.adminPort}\n`))
