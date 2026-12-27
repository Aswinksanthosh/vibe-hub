// Shared Windows/cross-platform TV auto-wake logic for TCL Fire TV over ADB.
// Wakes TV (224), switches HDMI 1-4 (243-246), sets volume 0-100, and adjusts backlight
// from live weather + sunset (Open-Meteo: Sunny=100, Cloudy/Evening=60, Night=30).
// Config lives ONLY locally in ~/.vibehub/tv-wake.json (never in GitHub).

import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

export const HDMI_KEYS = { 1: 243, 2: 244, 3: 245, 4: 246 }
export const TV_TASK_NAME = 'VibeHub-TV-Wake'

export function tvConfigPath(home = homedir()) {
  return join(home, '.vibehub', 'tv-wake.json')
}

export function validateTvConfig(raw) {
  const ip = String(raw?.ip ?? '').trim()
  if (!/^(\d{1,3}\.){3}\d{1,3}$/.test(ip) || ip.split('.').some((n) => Number(n) > 255)) {
    throw new Error(`Invalid IPv4 address: ${ip}`)
  }
  const hdmi = Number(raw?.hdmi ?? 3)
  if (![1, 2, 3, 4].includes(hdmi)) throw new Error('HDMI port must be 1, 2, 3 or 4.')
  let vol = null
  if (raw?.vol !== '' && raw?.vol !== null && raw?.vol !== undefined) {
    vol = Number(raw.vol)
    if (!Number.isInteger(vol) || vol < 0 || vol > 100) throw new Error('Volume must be 0..100.')
  }
  let lat = null
  let lon = null
  const hasLat = raw?.lat !== '' && raw?.lat !== null && raw?.lat !== undefined
  const hasLon = raw?.lon !== '' && raw?.lon !== null && raw?.lon !== undefined
  if (hasLat || hasLon) {
    lat = Number(raw.lat)
    lon = Number(raw.lon)
    if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lon) || lon < -180 || lon > 180) {
      throw new Error('Latitude (-90..90) and longitude (-180..180) must be valid numbers.')
    }
  }
  return { ip, hdmi, vol, lat, lon }
}

export function loadTvConfig(file = tvConfigPath()) {
  if (!existsSync(file)) return null
  return validateTvConfig(JSON.parse(readFileSync(file, 'utf8')))
}

export function saveTvConfig(cfg, file = tvConfigPath()) {
  const clean = validateTvConfig(cfg)
  mkdirSync(join(file, '..'), { recursive: true })
  writeFileSync(file, JSON.stringify(clean, null, 2) + '\n', { mode: 0o600 })
  return clean
}

export function pickBrightness(data) {
  const isDay = Number(data?.current?.is_day)
  const cloud = Number(data?.current?.cloud_cover ?? 0)
  const nowIso = String(data?.current?.time || '')
  const sunsetIso = String(data?.daily?.sunset?.[0] || '')
  if (isDay === 0) return { level: 30, reason: 'night' }
  if (nowIso && sunsetIso) {
    const minsToSunset = (Date.parse(sunsetIso) - Date.parse(nowIso)) / 60000
    if (Number.isFinite(minsToSunset) && minsToSunset <= 60) return { level: 60, reason: 'evening' }
  }
  if (cloud >= 65) return { level: 60, reason: 'cloudy' }
  return { level: 100, reason: 'sunny' }
}

// Proven Fire OS 8 TCL Picture menu slider sequence, chunked into <=25 keys per shell call.
export function backlightKeyChunks(target) {
  const t = Math.max(0, Math.min(100, Math.round(Number(target))))
  const keys = [20, 20, ...Array(100).fill(21), ...Array(t).fill(22), 4, 4, 4]
  const chunks = []
  for (let i = 0; i < keys.length; i += 25) chunks.push(keys.slice(i, i + 25).map(String))
  return chunks
}

export function runProcess(file, args, { timeout = 15000 } = {}) {
  return new Promise((resolve) => {
    let stdout = ''
    let stderr = ''
    let done = false
    const finish = (code) => {
      if (!done) {
        done = true
        resolve({ code, stdout, stderr })
      }
    }
    let p
    try {
      p = spawn(file, args, { windowsHide: true })
    } catch (err) {
      return finish(-1)
    }
    const timer = setTimeout(() => {
      try {
        p.kill()
      } catch {}
      finish(-2)
    }, timeout)
    p.stdout?.on('data', (d) => (stdout += d))
    p.stderr?.on('data', (d) => (stderr += d))
    p.on('error', () => {
      clearTimeout(timer)
      finish(-1)
    })
    p.on('close', (code) => {
      clearTimeout(timer)
      finish(code ?? 1)
    })
  })
}

export async function findAdbWin(run = runProcess, localAppData = process.env.LOCALAPPDATA) {
  if ((await run('adb', ['version'])).code === 0) return 'adb'
  if (localAppData) {
    const pkgs = join(localAppData, 'Microsoft', 'WinGet', 'Packages')
    if (existsSync(pkgs)) {
      for (const d of readdirSync(pkgs)) {
        const exe = join(pkgs, d, 'platform-tools', 'adb.exe')
        if (existsSync(exe)) return exe
      }
    }
  }
  return null
}

// Check if an HDMI display (VideoOutputTechnology == 5) is active on Windows via WMI.
export async function isHdmiConnectedWin(run = runProcess) {
  const ps = 'try { $m = Get-CimInstance -Namespace root\\wmi -ClassName WmiMonitorConnectionParams -ErrorAction Stop | Where-Object { $_.Active -and $_.VideoOutputTechnology -eq 5 }; if ($m) { "connected" } else { "disconnected" } } catch { "unknown" }'
  const r = await run('powershell.exe', ['-NoProfile', '-Command', ps], { timeout: 8000 })
  return r.stdout.trim() === 'connected'
}

export async function fetchWeather(lat, lon, fetchFn = fetch) {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=cloud_cover,is_day&daily=sunrise,sunset&timezone=auto&forecast_days=1`
  const res = await fetchFn(url, { signal: AbortSignal.timeout(5000) })
  if (!res.ok) return null
  return res.json()
}

export async function runTvWake(cfg, deps = {}) {
  const clean = validateTvConfig(cfg)
  const run = deps.run || runProcess
  const sleep = deps.sleep || ((ms) => new Promise((r) => setTimeout(r, ms)))
  const force = Boolean(deps.force)
  const checkHdmi = deps.checkHdmi || isHdmiConnectedWin
  const getWeather = deps.getWeather || fetchWeather
  const log = deps.log || console.log

  if (!force) {
    const connected = await checkHdmi(run)
    if (!connected) {
      log('No HDMI display connected: skipping TV wake.')
      return { skipped: true }
    }
  }

  const adb = deps.adb || (await findAdbWin(run))
  if (!adb) throw new Error('adb not found. Run Setup-TV-Wake.cmd or install Google.PlatformTools.')

  const target = `${clean.ip}:5555`
  let connected = false
  for (let i = 0; i < 10; i++) {
    const r = await run(adb, ['connect', target])
    if (/connected to|already connected/i.test(r.stdout + r.stderr)) {
      connected = true
      break
    }
    await sleep(2000)
  }
  if (!connected) throw new Error(`Could not connect to TV over ADB at ${target}.`)

  await run(adb, ['-s', target, 'shell', 'input', 'keyevent', '224'])
  await sleep(2000)
  await run(adb, ['-s', target, 'shell', 'input', 'keyevent', String(HDMI_KEYS[clean.hdmi])])
  log(`TV awake and switched to HDMI ${clean.hdmi}.`)

  if (clean.vol !== null) {
    await run(adb, ['-s', target, 'shell', 'cmd', 'media_session', 'volume', '--stream', '3', '--set', String(clean.vol)])
    log(`TV volume set to ${clean.vol}%.`)
  }

  let brightness = null
  if (clean.lat !== null && clean.lon !== null) {
    try {
      const data = await getWeather(clean.lat, clean.lon)
      if (data) {
        brightness = pickBrightness(data)
        await sleep(2000)
        await run(adb, ['-s', target, 'shell', 'input', 'keyevent', '176'])
        await sleep(1000)
        await run(adb, ['-s', target, 'shell', 'input', 'keyevent', '20', '20', '23'])
        await sleep(1000)
        for (const chunk of backlightKeyChunks(brightness.level)) {
          await run(adb, ['-s', target, 'shell', 'input', 'keyevent', ...chunk])
        }
        log(`TV brightness: ${brightness.level} (${brightness.reason}).`)
      }
    } catch {
      // Offline or timeout: skip brightness cleanly.
    }
  }

  return { skipped: false, hdmi: clean.hdmi, vol: clean.vol, brightness }
}
