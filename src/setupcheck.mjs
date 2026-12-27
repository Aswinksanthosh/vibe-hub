// Checks which laptop-console features are installed on this PC (Bazzite/Linux or Windows).
// Read-only, zero user input accepted, returns progress bar totals + per-feature sub-ticks + fix hints.

import { execFile } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

function runCheck(cmd, args, timeout = 3000) {
  return new Promise((resolve) => {
    try {
      execFile(cmd, args, { timeout, windowsHide: true }, (err, stdout) => {
        resolve({ ok: !err, out: String(stdout || '').trim() })
      })
    } catch {
      resolve({ ok: false, out: '' })
    }
  })
}

async function defaultHasCmd(name, platform) {
  if (platform === 'win32') return (await runCheck('where.exe', [name])).ok
  const r = await runCheck('sh', ['-c', `command -v "$1" >/dev/null 2>&1 || [ -x "$HOME/.linuxbrew/bin/$1" ] || [ -x "/home/linuxbrew/.linuxbrew/bin/$1" ]`, '_', name])
  return r.ok
}

async function defaultHasService(unit) {
  const r = await runCheck('systemctl', ['--user', 'is-enabled', unit])
  if (r.ok) return true
  const a = await runCheck('systemctl', ['--user', 'is-active', unit])
  return a.ok
}

async function defaultHasFlatpak(appId) {
  return (await runCheck('flatpak', ['info', appId])).ok
}

async function defaultHasWinTask(name) {
  return (await runCheck('schtasks.exe', ['/Query', '/TN', name])).ok
}

function hasRepo(root, names) {
  if (!root || !existsSync(root)) return false
  let dirs = []
  try {
    dirs = readdirSync(root).map((d) => d.toLowerCase())
  } catch {
    return false
  }
  return names.some((n) => dirs.includes(n.toLowerCase()))
}

function summarize(id, name, steps, fix) {
  const passed = steps.filter((s) => s.ok).length
  const total = steps.length
  const state = passed === total ? 'ok' : passed > 0 ? 'partial' : 'missing'
  return {
    id,
    name,
    ok: state === 'ok',
    state,
    passed,
    total,
    summary: state === 'ok' ? 'Ready' : `${passed} of ${total} ready`,
    steps,
    fix,
  }
}

export async function checkLaptopSetup(opts = {}) {
  const platform = opts.platform || process.platform
  const root = opts.root || ''
  const home = opts.home || homedir()
  const hasCmd = opts.hasCmd || ((c) => defaultHasCmd(c, platform))
  const hasService = opts.hasService || defaultHasService
  const hasFlatpak = opts.hasFlatpak || defaultHasFlatpak
  const hasWinTask = opts.hasWinTask || defaultHasWinTask
  const fileExists = opts.fileExists || existsSync

  const isWin = platform === 'win32'

  const [gitOk, adbOk, ffmpegOk, pyOk] = await Promise.all([
    hasCmd('git'),
    hasCmd('adb'),
    hasCmd('ffmpeg'),
    isWin ? hasCmd('python') : hasCmd('python3'),
  ])

  const items = []

  // 1. Vibe Hub
  const hubBoot = isWin ? await hasWinTask('VibeHub') : await hasService('vibehub.service')
  items.push(
    summarize(
      'vibehub',
      'Vibe Hub',
      [
        { label: 'Hub running now', ok: true },
        { label: 'Starts at boot', ok: hubBoot },
        { label: 'Git installed', ok: gitOk },
      ],
      isWin ? 'Double-click Install.cmd inside the vibe-hub folder.' : 'Run: bash linux/install.sh inside the vibe-hub folder.',
    ),
  )

  // 2. RemoteTv (TV Auto-Wake + Hourly Weather Brightness)
  const tvRepo = hasRepo(root, ['RemoteTv'])
  const tvCfg = isWin ? fileExists(join(home, '.remotetv', 'tv-wake.json')) : fileExists(join(home, '.config', 'remotetv', 'tv-wake.env'))
  const [tvWake, tvWeather] = isWin
    ? await Promise.all([hasWinTask('RemoteTv-Wake'), hasWinTask('RemoteTv-Weather')])
    : await Promise.all([hasService('remotetv-wake.service'), hasService('remotetv-weather.timer')])

  items.push(
    summarize(
      'remotetv',
      'RemoteTv (TV Auto-Wake & Weather)',
      [
        { label: 'RemoteTv repo cloned', ok: tvRepo },
        { label: 'ADB installed', ok: adbOk },
        { label: 'TV IP & settings saved locally', ok: tvCfg },
        { label: 'Boot HDMI auto-wake enabled', ok: tvWake },
        { label: 'Hourly weather brightness enabled', ok: tvWeather },
      ],
      isWin
        ? 'Clone RemoteTv and double-click Setup-TV-Wake.cmd (enter TV IP, HDMI 3, Volume 40, city lat/lon).'
        : 'Clone RemoteTv, install adb (brew install android-platform-tools), then run: bash linux/tv-wake-install.sh <TV_IP> 3 40 <LAT> <LON>',
    ),
  )

  // 3. RemotePc (Windows only)
  if (isWin) {
    const rpcRepo = hasRepo(root, ['RemotePc'])
    const rpcTask = await hasWinTask('RemotePc')
    items.push(
      summarize(
        'remotepc',
        'RemotePc (Windows Phone Remote)',
        [
          { label: 'RemotePc repo cloned', ok: rpcRepo },
          { label: 'Sign-in service enabled', ok: rpcTask },
        ],
        'Clone RemotePc and double-click Install.cmd.',
      ),
    )
  }

  // 4. Vibe Edit
  const veRepo = hasRepo(root, ['vibe-editing', 'vibe-edit'])
  items.push(
    summarize(
      'vibeedit',
      'Vibe Edit',
      [
        { label: 'vibe-editing repo cloned', ok: veRepo },
        { label: 'Python installed', ok: pyOk },
        { label: 'ffmpeg installed', ok: ffmpegOk },
      ],
      'Clone vibe-editing into your projects folder and make sure Python + ffmpeg are installed.',
    ),
  )

  // Linux / Bazzite console extras
  if (!isWin) {
    const [gsrApp, replaySvc1, replaySvc2, clips1, clips2, resilioSvc, kodiApp] = await Promise.all([
      hasFlatpak('com.dec05eba.gpu_screen_recorder'),
      hasService('vibehub-replay.service'),
      hasService('instant-replay.service'),
      hasService('vibehub-export-clips.timer'),
      hasService('steam-clips-export.timer'),
      hasService('resilio-sync.service'),
      hasFlatpak('tv.kodi.Kodi'),
    ])

    items.push(
      summarize(
        'replay',
        'Instant Replay',
        [
          { label: 'GPU Screen Recorder Flatpak', ok: gsrApp },
          { label: 'Background recorder service enabled', ok: replaySvc1 || replaySvc2 },
        ],
        'Run: bash linux/replay-service.sh --boot (or Tutorials/replay/install.sh).',
      ),
    )

    items.push(
      summarize(
        'clips',
        'Steam Clips Exporter',
        [
          { label: 'ffmpeg installed', ok: ffmpegOk },
          { label: '2-minute clip export timer enabled', ok: clips1 || clips2 },
        ],
        'Run: bash linux/auto-export-clips.sh (or Tutorials/steam-clips/install.sh).',
      ),
    )

    items.push(
      summarize(
        'sync',
        'Phone Clip Sync (Resilio)',
        [{ label: 'resilio-sync.service enabled', ok: resilioSvc }],
        'Run: bash Tutorials/sync/install.sh, then pair ~/Videos/Clips at http://localhost:8888/gui/.',
      ),
    )

    items.push(
      summarize(
        'movies',
        'Couch Movies (Kodi)',
        [{ label: 'Kodi Flatpak installed', ok: kodiApp }],
        'Run: flatpak install -y flathub tv.kodi.Kodi, add Kodi to Steam, then add Home folder -> Videos.',
      ),
    )
  }

  const done = items.filter((x) => x.ok).length
  const total = items.length
  const stepDone = items.reduce((a, x) => a + x.passed, 0)
  const stepTotal = items.reduce((a, x) => a + x.total, 0)
  const percent = stepTotal ? Math.round((stepDone / stepTotal) * 100) : 0

  return { platform, done, total, stepDone, stepTotal, percent, items }
}
