/**
 * Remote PC without its own web server: the same pieces app.mjs puts together (settings, PIN, buttons, Windows actions), handed to
 * Vibe Hub, which serves them under /api/pc/ with ITS pairing. Everything of the old program keeps working because it keeps using
 * the same folder (~/.remortstartpc: settings, PIN, buttons.json, apps.json, games.json ...).
 */
import { readFileSync, readdirSync } from 'node:fs'
import { networkInterfaces } from 'node:os'
import { join } from 'node:path'
import { createActions, runCommand } from './actions.mjs'
import { createLinuxActions } from './linux-actions.mjs'
import { createPower } from '../power.mjs'
import { createLinuxPc, realLaunch } from '../linuxpc.mjs'
import { realRun } from '../services.mjs'
import { loadConfig } from './config.mjs'
import { runDoctor } from './doctor.mjs'
import { writeAtomic } from './fsutil.mjs'
import { dataPaths, RESTART_CODE } from './paths.mjs'
import { createPin } from './pin.mjs'
import { connect } from './probe.mjs'
import { createPcApi } from './server.mjs'
import { createSettings } from './settings.mjs'
import { runStartup } from './startup.mjs'
import { knownPcs, sendMagicPacket } from './wake.mjs'

/** `auth` is the hub's pairing (the same phones may use the PC controls). Returns { api, actions, ... }. */
export function createPc({ auth, home, platform = process.platform, exit = (c) => process.exit(c), log = console.log, version = '', appDir = '' } = {}) {
  const paths = dataPaths(home)
  const config = loadConfig(paths.config)
  const actions =
    platform === 'win32'
      ? createActions({
          files: { buttons: paths.buttons, apps: paths.apps, games: paths.games, favorites: paths.favorites, switchLog: paths.switchLog, mode: paths.mode },
          version,
          // Remote PC is updated together with Vibe Hub (Restart everything), never by its own updater.
          update: async () => 'Remote PC is part of Vibe Hub now: use Restart everything to update.',
          updateInfo: () => ({ available: false, boot: Date.now().toString(36) }),
          restart: () => {
            setTimeout(() => exit(RESTART_CODE), 1500) // the hub's launcher starts it again at once
            return 'Restarting Vibe Hub: reload this page in about 15 seconds.'
          },
          readdir: readdirSync,
        })
      : platform === 'linux'
        ? createLinuxActions({
            run: realRun,
            power: createPower({ run: realRun }),
            lpc: createLinuxPc({ run: realRun }),
            launch: realLaunch,
            version,
            platform,
            restart: () => setTimeout(() => exit(RESTART_CODE), 1500),
          })
        : null
  const pin = createPin({ file: paths.pin })
  const settings = createSettings({ file: paths.config, appsFile: paths.apps, config, pin, run: runCommand, platform, version, appDir })
  const diagnostics = async () => {
    const d = await runDoctor({ paths, run: runCommand, interfaces: networkInterfaces(), fetchFn: globalThis.fetch })
    const lines = d.results.map((r) => `${r.level === 'ok' ? '[ OK ]' : r.level === 'warn' ? '[ !! ]' : '[FAIL]'} ${r.name}: ${r.detail}${r.fix ? `\n        -> ${r.fix}` : ''}`)
    for (const f of actions?.problems?.() ?? []) lines.push(`[ !! ] Could not read ${f.what} (${f.seconds} s ago): ${f.message}`)
    if (d.log) lines.push('', 'Last lines of the log:', ...d.log.split('\n').map((l) => `  ${l}`))
    return { lines, problems: d.problems }
  }
  const api = createPcApi({
    auth,
    pin,
    settings,
    diagnostics,
    actions,
    config,
    others: () => knownPcs(paths.pcs),
    wake: (pc) => sendMagicPacket(pc.mac, { broadcast: pc.broadcast }),
    probe: (pc) => connect(pc.page),
    version,
  })
  /** Warm the slow lookups and run the once-per-boot things from the PC settings (Steam Big Picture). */
  const start = () => {
    if (actions) actions.info().catch(() => {})
    runStartup({ config, actions, stampFile: paths.startup, read: (f) => readFileSync(f, 'utf8'), write: (f, t) => writeAtomic(f, t), log: (m) => log(m) }).catch(() => {})
  }
  return { api, actions, settings, pin, paths, config, start, control: Boolean(actions) }
}
