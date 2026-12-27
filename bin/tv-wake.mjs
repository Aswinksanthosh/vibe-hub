#!/usr/bin/env node
// Windows CLI for TCL Fire TV auto-wake + HDMI + volume + weather brightness.
// Usage:
//   node bin/tv-wake.mjs           (run at sign-in; skips if no HDMI display)
//   node bin/tv-wake.mjs --force   (run now, skip HDMI check)
//   node bin/tv-wake.mjs --setup   (interactive setup + Windows sign-in task)
//   node bin/tv-wake.mjs --remove  (delete task and saved config)

import { rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { fileURLToPath } from 'node:url'
import {
  findAdbWin,
  loadTvConfig,
  runProcess,
  runTvWake,
  saveTvConfig,
  TV_TASK_NAME,
  tvConfigPath,
} from '../src/tv-wake.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const SCRIPT = join(HERE, 'tv-wake.mjs')
const arg = process.argv[2] || ''

async function setup() {
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  try {
    const existing = loadTvConfig()
    console.log('\n=== Vibe Hub: Windows TV Auto-Wake Setup ===')
    console.log('Runs automatically at Windows sign-in when HDMI is connected.')
    console.log('Your TV IP and coordinates stay ONLY on this PC (never in GitHub).\n')

    const ask = async (label, def) => {
      const hint = def !== undefined && def !== null && def !== '' ? ` [${def}]` : ''
      const ans = (await rl.question(`${label}${hint}: `)).trim()
      return ans || (def ?? '')
    }

    const ip = await ask('TV IP address (Settings > My Fire TV > About > Network)', existing?.ip || '')
    const hdmi = await ask('HDMI port (1-4)', existing?.hdmi ?? 3)
    const vol = await ask('Volume on boot (0-100, or blank to leave unchanged)', existing?.vol ?? 30)
    const lat = await ask('City latitude for weather/sunset brightness (blank to skip)', existing?.lat ?? '')
    const lon = lat ? await ask('City longitude', existing?.lon ?? '') : ''

    const saved = saveTvConfig({ ip, hdmi, vol, lat, lon })
    console.log(`\nSaved settings to ${tvConfigPath()}`)

    let adb = await findAdbWin()
    if (!adb && process.platform === 'win32') {
      console.log('Installing ADB (Google.PlatformTools) via winget...')
      await runProcess('winget', ['install', '-e', '--id', 'Google.PlatformTools', '--accept-source-agreements', '--accept-package-agreements'], { timeout: 120000 })
      adb = await findAdbWin()
    }
    if (!adb) {
      console.error('ADB not found. Install Google.PlatformTools and run Setup-TV-Wake.cmd again.')
      process.exit(1)
    }

    console.log(`Connecting to TV at ${saved.ip}:5555 (tick "Always allow" on TV if a popup appears)...`)
    const conn = await runProcess(adb, ['connect', `${saved.ip}:5555`])
    console.log((conn.stdout || conn.stderr).trim())

    if (process.platform === 'win32') {
      const nodeExe = process.execPath
      const psCmd = `powershell.exe -NoProfile -WindowStyle Hidden -Command "& '${nodeExe.replace(/'/g, "''")}' '${SCRIPT.replace(/'/g, "''")}'"`
      const tr = await runProcess('schtasks', ['/Create', '/F', '/TN', TV_TASK_NAME, '/SC', 'ONLOGON', '/TR', psCmd])
      if (tr.code !== 0) {
        console.error('Could not create Windows sign-in task:', tr.stderr || tr.stdout)
        process.exit(1)
      }
      console.log(`Scheduled task "${TV_TASK_NAME}" created (runs hidden at Windows sign-in).`)
    }

    const runNow = (await ask('Test Wake + HDMI + Volume + Brightness right now? (y/n)', 'y')).toLowerCase()
    if (runNow === 'y' || runNow === 'yes') {
      await runTvWake(saved, { force: true, adb })
    }
    console.log('\nAll set! To remove later, run: node bin/tv-wake.mjs --remove')
  } finally {
    rl.close()
  }
}

async function remove() {
  if (process.platform === 'win32') {
    await runProcess('schtasks', ['/Delete', '/F', '/TN', TV_TASK_NAME])
  }
  rmSync(tvConfigPath(), { force: true })
  console.log(`Removed ${TV_TASK_NAME} and ${tvConfigPath()}.`)
}

try {
  if (arg === '--setup') await setup()
  else if (arg === '--remove') await remove()
  else if (arg === '' || arg === '--force') {
    const cfg = loadTvConfig()
    if (!cfg) {
      console.error('Not set up yet. Double-click Setup-TV-Wake.cmd first.')
      process.exit(1)
    }
    await runTvWake(cfg, { force: arg === '--force' })
  } else {
    console.error('Usage: node bin/tv-wake.mjs [--force | --setup | --remove]')
    process.exit(2)
  }
} catch (err) {
  console.error(err.message || err)
  process.exit(1)
}
