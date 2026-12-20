/**
 * Boot menu (rEFInd) switch: put the rEFInd menu first in the laptop's boot order, or take it out again so Windows starts straight away.
 *
 * Changing the firmware boot order needs administrator rights, so a one-time setup (Install.cmd or Boot-Setup.cmd, run as administrator)
 * creates three scheduled tasks with a FIXED command each: status, on, off. The phone can only ask the hub for "on" or "off"; the hub
 * starts one of those three tasks by name. No ID, path or text from the phone ever reaches a command.
 *
 * rEFInd is not signed, so it only starts with Secure Boot OFF (a BIOS setting nothing here can change). "On" is therefore refused
 * unless Secure Boot reads as off, both here and inside the administrator task itself.
 * Entries are found by the file name rEFInd boots from (refind_x64.efi), never by a stored ID, and the Windows entry is never touched.
 * The elevated tasks write their answer to %ProgramData%\VibeHubBoot\boot.json (read-only for normal users); the hub only reads that file.
 * The labels bcdedit prints are translated on other languages of Windows, so they are never matched: only GUIDs and the file name are.
 */

import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

export const BOOT_TASK = { status: 'VibeHub-BootMenu-Status', on: 'VibeHub-BootMenu-On', off: 'VibeHub-BootMenu-Off', conf: 'VibeHub-BootMenu-Default', confLinux: 'VibeHub-BootMenu-DefaultLinux' }
export const bootDir = (env = process.env) => join(env.ProgramData || 'C:\\ProgramData', 'VibeHubBoot')

/** Shared PowerShell helpers: find the rEFInd entries, read the boot order, write the answer file. */
const COMMON = String.raw`$ErrorActionPreference = 'SilentlyContinue'
$dir = Join-Path $env:ProgramData 'VibeHubBoot'
New-Item -ItemType Directory -Force -Path $dir | Out-Null
$guid = '\{[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}\}'
function Get-Refind {
  $all = bcdedit /enum firmware | Out-String
  foreach ($b in ($all -split '(?:\r?\n){2,}')) {
    if ($b -match 'refind\d*\\refind_x64\.efi') {
      $main = $b -match '\\EFI\\refind\\refind_x64\.efi'
      if ($b -match $guid) { [pscustomobject]@{ Id = $Matches[0]; Main = $main } }
    }
  }
}
function Get-Order {
  $fw = bcdedit /enum '{fwbootmgr}' | Out-String
  [regex]::Matches($fw, ($guid + '|\{bootmgr\}')) | ForEach-Object { $_.Value }
}
function Get-SecureBoot {
  try { if (Confirm-SecureBootUEFI) { 'on' } else { 'off' } } catch { 'unknown' }
}
function Write-Status {
  $ids = @(Get-Refind | ForEach-Object { $_.Id })
  $order = @(Get-Order)
  $on = ($order.Count -gt 0) -and ($ids -contains $order[0])
  $o = [ordered]@{ secureBoot = (Get-SecureBoot); entries = $ids.Count; on = $on; at = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds() }
  ($o | ConvertTo-Json -Compress) | Set-Content -Path (Join-Path $dir 'boot.json') -Encoding ASCII
}`

export const STATUS_COMMAND = `${COMMON}\nWrite-Status`

/** ON: only while Secure Boot is off, and only the rEFInd entry (the one in \EFI\refind first). */
export const ON_COMMAND = `${COMMON}
if ((Get-SecureBoot) -eq 'off') {
  $e = @(Get-Refind) | Sort-Object Main -Descending | Select-Object -First 1
  if ($e) { bcdedit /set '{fwbootmgr}' displayorder $e.Id /addfirst | Out-Null }
}
Write-Status`

/** OFF: take every rEFInd entry out of the boot order (the entries themselves stay, so "on" works again later). */
export const OFF_COMMAND = `${COMMON}
foreach ($e in @(Get-Refind)) { bcdedit /set '{fwbootmgr}' displayorder $e.Id /remove | Out-Null }
Write-Status`

/**
 * DEFAULT: rEFInd's own settings file on the EFI partition gets "timeout 5" and "default_selection Microsoft", so Windows starts by itself
 * after 5 seconds and Bazzite (or anything else) can be picked in that time. Only refind.conf is touched: a backup is made once
 * (refind.conf.vibehub-bak), the old timeout / default_selection lines are commented out, and our own block is rewritten each time.
 * The EFI partition is opened on a free drive letter and released again. The answer goes to conf.json.
 */
const defaultCommand = (selection, message) => String.raw`$ErrorActionPreference = 'Stop'
$dir = Join-Path $env:ProgramData 'VibeHubBoot'
New-Item -ItemType Directory -Force -Path $dir | Out-Null
function Done($ok, $msg) {
  $o = [ordered]@{ ok = $ok; message = $msg; at = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds() }
  ($o | ConvertTo-Json -Compress) | Set-Content -Path (Join-Path $dir 'conf.json') -Encoding ASCII
}
$letter = $null
try {
  $letter = @('S','T','U','V','W','X','Y','Z') | Where-Object { -not (Test-Path ($_ + ':\')) } | Select-Object -First 1
  if (-not $letter) { Done $false 'No free drive letter to open the EFI partition.'; return }
  mountvol ($letter + ':') /S
  $conf = $letter + ':\EFI\refind\refind.conf'
  if (-not (Test-Path $conf)) { Done $false 'The rEFInd settings file was not found on the EFI partition.'; return }
  if (-not (Test-Path ($conf + '.vibehub-bak'))) { Copy-Item $conf ($conf + '.vibehub-bak') }
  $begin = '# VibeHub default begin'
  $end = '# VibeHub default end'
  $keep = @()
  $skip = $false
  foreach ($l in (Get-Content $conf)) {
    if ($l -eq $begin) { $skip = $true; continue }
    if ($l -eq $end) { $skip = $false; continue }
    if ($skip) { continue }
    $keep += ($l -replace '^\s*(timeout|default_selection)\b', '#$&')
  }
  $keep += @('', $begin, 'timeout 5', '${selection}', $end)
  Set-Content -Path $conf -Value $keep -Encoding ASCII
  Done $true '${message}'
} catch { Done $false ('Could not change the settings: ' + $_.Exception.Message) }
finally { if ($letter -and (Test-Path ($letter + ':\'))) { mountvol ($letter + ':') /D } }`

export const DEFAULT_COMMAND = defaultCommand('default_selection Microsoft', 'Windows is the default; the rEFInd menu waits 5 seconds.')
/** Bazzite first: rEFInd takes the first entry whose title contains one of these words (the owner's Bazzite entry is a Fedora-based Linux). */
export const LINUX_SELECTION = 'Bazzite,Fedora'
export const DEFAULT_LINUX_COMMAND = defaultCommand(`default_selection "${LINUX_SELECTION}"`, 'Bazzite is the default; the rEFInd menu waits 5 seconds. If the wrong one starts, press the Windows button here or tell Claude the exact name in the rEFInd menu.')

export const BOOT_TASKS = [
  { name: BOOT_TASK.status, command: STATUS_COMMAND },
  { name: BOOT_TASK.on, command: ON_COMMAND },
  { name: BOOT_TASK.off, command: OFF_COMMAND },
  { name: BOOT_TASK.conf, command: DEFAULT_COMMAND },
  { name: BOOT_TASK.confLinux, command: DEFAULT_LINUX_COMMAND },
]

const b64 = (script) => Buffer.from(String(script), 'utf16le').toString('base64')

/**
 * Run once as administrator: the answer folder (normal users may only read it) and the tasks (no trigger: they only run when asked).
 * It is done in SEVERAL SMALL steps, one PowerShell call each: all of it in one call would be longer than Windows allows on a command line
 * (about 32,700 characters). Every step prints "ok" when it worked.
 */
const SETUP_DIR = String.raw`$dir = Join-Path $env:ProgramData 'VibeHubBoot'
New-Item -ItemType Directory -Force -Path $dir | Out-Null
icacls $dir /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-32-545:(OI)(CI)RX' | Out-Null`
const setupTask = (t) => String.raw`$user = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$t = @('${t.name}', '${b64(t.command)}')
$a = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument ('-NoProfile -NonInteractive -WindowStyle Hidden -EncodedCommand ' + $t[1])
$p = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Highest
Register-ScheduledTask -TaskName $t[0] -Action $a -Principal $p -Force | Out-Null`
export const bootSetupSteps = () => [SETUP_DIR, ...BOOT_TASKS.map(setupTask)].map((s) => `${s}\n'ok'`)
/** All the steps as one script (what each step does, together; boot-setup.mjs runs them one by one). */
export const bootSetupScript = () => [SETUP_DIR, ...BOOT_TASKS.map(setupTask)].join('\n') + "\n'ok'"

/** Run as administrator by Install.cmd -Uninstall: the tasks and the answer folder go away. */
export const bootRemoveScript = String.raw`foreach ($n in @(${Object.values(BOOT_TASK).map((n) => `'${n}'`).join(', ')})) { Unregister-ScheduledTask -TaskName $n -Confirm:$false -ErrorAction SilentlyContinue }
Remove-Item (Join-Path $env:ProgramData 'VibeHubBoot') -Recurse -Force -ErrorAction SilentlyContinue`

/** The answer file the tasks write: { secureBoot: 'on'|'off'|'unknown', entries, on, at } or null. */
export function parseBootState(text) {
  try {
    const j = JSON.parse(String(text).replace(/^\uFEFF/, ''))
    const secureBoot = ['on', 'off', 'unknown'].includes(j.secureBoot) ? j.secureBoot : 'unknown'
    const entries = Number.isInteger(j.entries) && j.entries >= 0 && j.entries < 100 ? j.entries : 0
    return { secureBoot, entries, on: j.on === true, at: Number.isFinite(Number(j.at)) ? Number(j.at) : 0 }
  } catch {
    return null
  }
}

/** The answer file of the DEFAULT task: { ok, message, at } or null. */
export function parseConfState(text) {
  try {
    const j = JSON.parse(String(text).replace(/^\uFEFF/, ''))
    return { ok: j.ok === true, message: String(j.message ?? '').slice(0, 200), at: Number.isFinite(Number(j.at)) ? Number(j.at) : 0 }
  } catch {
    return null
  }
}

export function createBootMenu({ run, platform = process.platform, stateFile = join(bootDir(), 'boot.json'), confFile = join(dirname(stateFile), 'conf.json'), readText = (f) => readFileSync(f, 'utf8'), sleep = (ms) => new Promise((r) => setTimeout(r, ms)), log = () => {} } = {}) {
  const win = platform === 'win32'
  let busy = false
  const read = () => {
    try {
      return parseBootState(readText(stateFile))
    } catch {
      return null
    }
  }
  const ready = async () => (await run('schtasks.exe', ['/query', '/tn', BOOT_TASK.status])).ok

  /** Starts one of the three fixed tasks and waits (up to about 12 s) for a NEWER answer file. */
  async function ask(task) {
    const before = read()?.at ?? 0
    const r = await run('schtasks.exe', ['/run', '/tn', task])
    if (!r.ok) return { error: (r.err || 'Could not start the task.').slice(0, 160) }
    for (let i = 0; i < 24; i++) {
      await sleep(500)
      const now = read()
      if (now && now.at > before) return { state: now }
    }
    return { error: 'The laptop did not answer in time. Try again in a minute.' }
  }

  async function status() {
    if (!win) return { supported: false }
    if (!(await ready())) return { supported: true, ready: false, message: 'Not set up yet: run Boot-Setup.cmd (or Install.cmd) once on the laptop. It asks for administrator rights.' }
    const r = await ask(BOOT_TASK.status)
    if (r.error) return { supported: true, ready: true, error: r.error }
    return { supported: true, ready: true, ...r.state }
  }

  async function set(wantOn) {
    if (!win) return { error: 'Only works on the Windows laptop.' }
    if (typeof wantOn !== 'boolean') return { error: 'Say on or off.' }
    if (busy) return { error: 'Busy: wait a few seconds.' }
    busy = true
    try {
      if (!(await ready())) return { error: 'Not set up yet: run Boot-Setup.cmd (or Install.cmd) once on the laptop.' }
      const before = await ask(BOOT_TASK.status)
      if (before.error) return { error: before.error }
      const s = before.state
      if (wantOn) {
        if (s.entries === 0) return { ok: false, message: 'rEFInd is not installed on this laptop (no rEFInd boot entry was found), so there is no menu to turn on.', state: s }
        if (s.secureBoot !== 'off') {
          return { ok: false, message: s.secureBoot === 'on' ? 'Secure Boot is on, and rEFInd cannot start with it. Turn Secure Boot off in the BIOS first (Security, Secure Boot, OS Type: Other OS), then try again. Nothing was changed.' : 'Could not tell whether Secure Boot is on, so nothing was changed.', state: s }
        }
      }
      if (s.on === wantOn) return { ok: true, message: wantOn ? 'The boot menu is already on.' : 'The boot menu is already off.', state: s }
      const r = await ask(wantOn ? BOOT_TASK.on : BOOT_TASK.off)
      if (r.error) return { ok: false, message: r.error }
      const ok = r.state.on === wantOn
      log(`boot menu ${wantOn ? 'ON' : 'OFF'}: ${ok ? 'ok' : 'did not change'}\n`)
      return { ok, message: ok ? (wantOn ? 'The boot menu is on. It shows the next time the laptop starts.' : 'The boot menu is off. Windows starts straight away.') : 'Asked Windows, but the boot order did not change.', state: r.state }
    } finally {
      busy = false
    }
  }

  /** Windows (or Bazzite) first with a 5 second menu (rEFInd's refind.conf). Works with Secure Boot on or off: it only edits a settings file. */
  async function setDefault(os = 'windows') {
    if (!win) return { error: 'Only works on the Windows laptop.' }
    if (os !== 'windows' && os !== 'linux') return { error: 'Pick Windows or Bazzite.' }
    const task = os === 'linux' ? BOOT_TASK.confLinux : BOOT_TASK.conf
    if (busy) return { error: 'Busy: wait a few seconds.' }
    busy = true
    try {
      const q = await run('schtasks.exe', ['/query', '/tn', task])
      if (!q.ok) return { error: 'Not set up yet: run Boot-Setup.cmd once more on the laptop (it asks for administrator rights).' }
      const readConf = () => {
        try {
          return parseConfState(readText(confFile))
        } catch {
          return null
        }
      }
      const before = readConf()?.at ?? 0
      const r = await run('schtasks.exe', ['/run', '/tn', task])
      if (!r.ok) return { error: (r.err || 'Could not start the task.').slice(0, 160) }
      for (let i = 0; i < 24; i++) {
        await sleep(500)
        const now = readConf()
        if (now && now.at > before) {
          log(`boot menu default (${os === 'linux' ? 'Bazzite' : 'Windows'}, 5 s): ${now.ok ? 'ok' : `FAILED ${now.message}`}\n`)
          return { ok: now.ok, message: now.message || (now.ok ? 'Done.' : 'It did not work.') }
        }
      }
      return { ok: false, message: 'The laptop did not answer in time. Try again in a minute.' }
    } finally {
      busy = false
    }
  }

  return { status, set, setDefault }
}
