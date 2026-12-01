#!/usr/bin/env node
// Starts vibe-hub. Exit 0 = another copy already runs (stop); 75 = restart now (after it updated itself).
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createAuth } from '../src/auth.mjs'
import { loadConfig, saveConfig } from '../src/config.mjs'
import { appendLog } from '../src/fsutil.mjs'
import { dataPaths } from '../src/paths.mjs'
import { createHub } from '../src/server.mjs'
import { createAway } from '../src/away.mjs'
import { createServices, realRun } from '../src/services.mjs'
import { basename } from 'node:path'
import { homedir } from 'node:os'
import { chooseRoot, findProjects, pull } from '../src/projects.mjs'
import { createUpdateAll, findRemotePc } from '../src/updateall.mjs'
import { createShell } from '../src/shell.mjs'
import { existsSync } from 'node:fs'
import { createLinks } from '../src/links.mjs'
import { startApp as startPc } from '../src/pc/app.mjs'
import { dataPaths as pcDataPaths } from '../src/pc/paths.mjs'

const paths = dataPaths()
if (!existsSync(paths.config)) saveConfig(paths.config, {})
const config = loadConfig(paths.config)
const log = (line) => appendLog(paths.log, `${new Date().toISOString()} ${line}`)
// If the projects folder in the settings holds no Git projects (a different folder on this laptop), use the folder this hub itself
// lives in: its sibling projects (vibe-edit, remote tv ...) are normally cloned next to it. Without this nothing is ever pulled.
{
  const picked = chooseRoot(config.root, config.hide, join(dirname(fileURLToPath(import.meta.url)), '..', '..'))
  if (picked.changed) {
    log(`no Git projects in ${config.root}; using ${picked.root} (where this hub lives) instead\n`)
    config.root = picked.root
  }
}
const auth = createAuth({ file: paths.phones })
const selfDir = join(dirname(fileURLToPath(import.meta.url)), '..')
const services = createServices({ ports: { ...config.servicePorts, hub: config.port }, builtIn: () => (config.remotePc ? ['remotepc'] : []) })
const shell = createShell({ defaultDir: config.root })
// The elevated admin helper (admin/agent.mjs) is a separate program on this PC; the hub only passes requests to it.
const adminCall = async (op, body) => {
  try {
    const res = await fetch(`http://127.0.0.1:${config.adminPort}/${op}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(8000) })
    return { status: res.status, data: await res.json().catch(() => ({ error: 'Bad answer from the admin helper.' })) }
  } catch {
    return { status: 503, data: { error: 'The admin helper is not running. On the laptop, run vibe-hub\'s Install.cmd (it asks for administrator rights once).' } }
  }
}
const away = createAway({ run: realRun, statePath: join(paths.dir, 'away.json'), log })
const names = () => findProjects(config.root, config.hide)
// Which program a project folder runs as (the folder names the owner's projects normally have; Remote PC is also found by its package).
const SERVICE_BY_FOLDER = { remotepc: 'remotepc', remortstartpc: 'remotepc', remotetv: 'remotetv', 'vibe-edit': 'vibeedit', vibeedit: 'vibeedit', 'vibe-hub': 'hub', vibehub: 'hub' }
const remotePcDir = () => findRemotePc(config.root, names())
const serviceOf = (n) => SERVICE_BY_FOLDER[n.toLowerCase()] ?? (remotePcDir() && basename(remotePcDir()) === n ? 'remotepc' : null)
const updateAll = createUpdateAll({ names, pull: (n) => pull(config.root, n), remotePc: remotePcDir, selfPull: () => pull(dirname(selfDir), basename(selfDir)), services, statePath: join(paths.dir, 'update-all.json'), selfName: basename(selfDir), serviceOf, log })
const pcPaths = pcDataPaths() // Remote PC's own settings folder (~/.remortstartpc): the built-in Remote PC keeps using it, so nothing has to be set up again
const pcAuth = createAuth({ file: pcPaths.phones })
const links = createLinks({ file: paths.links })
const editAuth = createAuth({ file: join(homedir(), '.vibeedit', 'phones.json') }) // Vibe Edit's paired phones (same laptop)
const saveSettings = (patch) => saveConfig(paths.config, { ...loadConfig(paths.config), ...patch })
const server = createHub({ config, auth, editAuth, pcAuth, links, saveSettings, services, shell, adminCall, away, updateAll, serviceOf, log, selfDir })
server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') process.exit(0)
  log(`server error: ${err.message}\n`)
  process.exit(1)
})
server.listen(config.port, '0.0.0.0', () => {
  log(`ready on port ${config.port}, projects in ${config.root}\n`)
  // Away mode may have run out while the laptop or the hub was off: put the settings back now.
  away.resume().catch((e) => log(`away resume failed: ${e.message}\n`))
  // Remote PC, built in. If the old separate Remote PC still runs it owns its port: this copy then stays out of the way until that one is stopped.
  if (config.remotePc) {
    startPc({ log: (l) => log(`${l}\n`), exit: (c) => process.exit(c) }).then(
      () => log('built-in Remote PC started\n'),
      (err) => log(err?.code === 'EADDRINUSE' ? 'built-in Remote PC not started: its port is in use (the old Remote PC is still running; stop or uninstall it to use the built-in one)\n' : `built-in Remote PC failed to start: ${err?.message}\n`),
    )
  }
})
