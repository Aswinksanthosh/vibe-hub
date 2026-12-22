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
import { createBootMenu } from '../src/bootmenu.mjs'
import { createGameMode } from '../src/gamemode.mjs'
import { createPower } from '../src/power.mjs'
import { createLinuxPc } from '../src/linuxpc.mjs'
import { createServices, realRun } from '../src/services.mjs'
import { basename } from 'node:path'
import { homedir, networkInterfaces } from 'node:os'
import { listAddresses, phoneUrl } from '../src/net.mjs'
import { qrToSvg } from '../src/qr.mjs'
import { chooseRoot, findProjects, pull } from '../src/projects.mjs'
import { createUpdateAll } from '../src/updateall.mjs'
import { createShell } from '../src/shell.mjs'
import { existsSync, readFileSync } from 'node:fs'
import { createLinks } from '../src/links.mjs'
import { createTrylist } from '../src/trylist.mjs'
import { createPc } from '../src/pc/module.mjs'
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
const services = createServices({ ports: { ...config.servicePorts, hub: config.port } })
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
const boot = createBootMenu({ run: realRun, log })
const gaming = createGameMode({ run: realRun, autoOn: () => loadConfig(paths.config).autoLaptop === true, saveAuto: (on) => saveSettings({ autoLaptop: on }) })
const power = createPower({ run: realRun })
const lpc = createLinuxPc({ run: realRun })
const names = () => findProjects(config.root, config.hide)
// Which program a project folder runs as (the folder names the owner's projects normally have).
const SERVICE_BY_FOLDER = { remotetv: 'remotetv', 'vibe-edit': 'vibeedit', 'vibe-editing': 'vibeedit', vibeedit: 'vibeedit', 'vibe-hub': 'hub', vibehub: 'hub' }
const serviceOf = (n) => SERVICE_BY_FOLDER[n.toLowerCase()] ?? null
const updateAll = createUpdateAll({ names, pull: (n) => pull(config.root, n), selfPull: () => pull(dirname(selfDir), basename(selfDir)), services, statePath: join(paths.dir, 'update-all.json'), selfName: basename(selfDir), serviceOf, log })
// The PC controls (formerly the separate Remote PC program) live inside the hub: same pairing, and they keep using Remote PC's own settings
// folder (~/.remortstartpc: settings, PIN, buttons, apps, games), so nothing has to be set up again.
const pcPaths = pcDataPaths()
const pc = config.pc ? createPc({ auth, log: (m) => log(`${m}\n`), exit: (c) => process.exit(c), version: JSON.parse(readFileSync(join(selfDir, 'package.json'), 'utf8')).version, appDir: existsSync(pcPaths.app) ? pcPaths.app : '' }) : null
const links = createLinks({ file: paths.links })
const trylist = createTrylist({ file: paths.tryMarks })
const editAuth = createAuth({ file: join(homedir(), '.vibeedit', 'phones.json') }) // Vibe Edit's paired phones (same laptop)
const saveSettings = (patch) => saveConfig(paths.config, { ...loadConfig(paths.config), ...patch })
const pairing = (label) => {
  const url0 = phoneUrl(listAddresses(networkInterfaces()), config.port, 'x', config.allow)
  if (!url0) throw new Error('No Tailscale address found. Open the Tailscale app, sign in, and try again.')
  const { key } = auth.add(label)
  const url = phoneUrl(listAddresses(networkInterfaces()), config.port, key, config.allow)
  return { url, svg: qrToSvg(url) }
}
const server = createHub({ config, auth, editAuth, pc, pairing, links, trylist, saveSettings, services, shell, adminCall, away, boot, power, lpc, gaming, updateAll, serviceOf, log, selfDir })
server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') process.exit(0)
  log(`server error: ${err.message}\n`)
  process.exit(1)
})
server.listen(config.port, '0.0.0.0', () => {
  log(`ready on port ${config.port}, projects in ${config.root}\n`)
  // Away mode may have run out while the laptop or the hub was off: put the settings back now.
  away.resume().catch((e) => log(`away resume failed: ${e.message}\n`))
  pc?.start()
  // Bazzite: the automatic switch to the laptop screen (off unless turned on in Settings). Checks every 10 s, from here, outside the session it may close.
  setInterval(() => gaming.tick().catch((e) => log(`gaming tick failed: ${e.message}\n`)), 10_000).unref()
})
