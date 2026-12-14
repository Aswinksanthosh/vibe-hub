# vibe-hub setup. Asks for administrator rights once (for the firewall rule), then:
# Node.js + Git (winget, only if missing) -> firewall rule for Tailscale -> hidden start at every sign-in -> start -> pair a phone.
# Run it again any time (it repairs and restarts). With -Uninstall it removes the start task and the firewall rule.
param([switch]$Uninstall)
$ErrorActionPreference = 'Stop'
$repo = $PSScriptRoot
$port = 8800
$task = 'VibeHub'
$rule = 'VibeHub'
$tsTask = 'VibeHubRestartTailscale'
$adminTask = 'VibeHubAdmin'
$adminDir = Join-Path $env:ProgramData 'VibeHubAdmin'
$dataDir = Join-Path $env:USERPROFILE '.vibehub'

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) {
  $argv = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$PSCommandPath`"")
  if ($Uninstall) { $argv += '-Uninstall' }
  Start-Process powershell -Verb RunAs -ArgumentList $argv -Wait
  exit
}

function Refresh-Path { $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User') }
function Have($name) { [bool](Get-Command $name -ErrorAction SilentlyContinue) }
function Stop-Admin {
  Stop-ScheduledTask -TaskName $adminTask -ErrorAction SilentlyContinue
  Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" | Where-Object { $_.CommandLine -like '*bin\admin-agent.mjs*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
}
function Stop-Hub {
  Stop-ScheduledTask -TaskName $task -ErrorAction SilentlyContinue
  Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" | Where-Object { $_.CommandLine -like '*bin\hub.mjs*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
}

try {
  if ($Uninstall) {
    Write-Host '== vibe-hub: removing ==' -ForegroundColor Cyan
    Stop-Hub
    Stop-Admin
    Unregister-ScheduledTask -TaskName $task -Confirm:$false -ErrorAction SilentlyContinue
    Unregister-ScheduledTask -TaskName $adminTask -Confirm:$false -ErrorAction SilentlyContinue
    if (Test-Path $adminDir) { Remove-Item $adminDir -Recurse -Force -ErrorAction SilentlyContinue }
    Unregister-ScheduledTask -TaskName $tsTask -Confirm:$false -ErrorAction SilentlyContinue
    foreach ($n in @('VibeHub-BootMenu-Status', 'VibeHub-BootMenu-On', 'VibeHub-BootMenu-Off')) { Unregister-ScheduledTask -TaskName $n -Confirm:$false -ErrorAction SilentlyContinue }
    Remove-Item (Join-Path $env:ProgramData 'VibeHubBoot') -Recurse -Force -ErrorAction SilentlyContinue
    netsh advfirewall firewall delete rule name=$rule | Out-Null
    Write-Host "Removed the start tasks (hub and admin helper), the admin PIN and the firewall rule. Your settings and paired phones stay in $dataDir (delete that folder to forget them)."
    return
  }

  Write-Host '== vibe-hub setup ==' -ForegroundColor Cyan
  if (-not (Have 'node') -or -not (Have 'git')) {
    if (-not (Have 'winget')) { throw 'winget is missing. Update "App Installer" in the Microsoft Store, then run Install.cmd again.' }
  }
  if (-not (Have 'node')) { Write-Host 'Installing Node.js ...'; winget install -e --id OpenJS.NodeJS.LTS --silent --accept-package-agreements --accept-source-agreements; Refresh-Path }
  if (-not (Have 'git')) { Write-Host 'Installing Git ...'; winget install -e --id Git.Git --silent --accept-package-agreements --accept-source-agreements; Refresh-Path }
  if (-not (Have 'node') -or -not (Have 'git')) { throw 'Node.js or Git was installed but this window cannot see it yet. Close this window and run Install.cmd again.' }
  $node = (Get-Command node).Source

  $tailscale = @("$env:ProgramFiles\Tailscale\tailscale.exe", "${env:ProgramFiles(x86)}\Tailscale\tailscale.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
  if (-not $tailscale) { Write-Host 'WARNING: Tailscale was not found. Install it and sign in (same account as your phone), or the phone cannot reach this laptop.' -ForegroundColor Yellow }

  New-Item -ItemType Directory -Force -Path $dataDir | Out-Null
  Stop-Hub

  # Only Tailscale addresses may reach the port.
  netsh advfirewall firewall delete rule name=$rule | Out-Null
  netsh advfirewall firewall add rule name=$rule dir=in action=allow protocol=TCP localport=$port remoteip=100.64.0.0/10 profile=any | Out-Null

  # The launcher starts hub.mjs again after a crash (exit 75 = restart now after an update, exit 0 = stop: another copy runs).
  $launcher = Join-Path $dataDir 'start.ps1'
  @"
`$ErrorActionPreference = 'SilentlyContinue'
`$env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
while (`$true) {
  & '$node' '$repo\bin\hub.mjs'
  if (`$LASTEXITCODE -eq 0) { break }
  if (`$LASTEXITCODE -ne 75) { Start-Sleep 5 }
}
"@ | Set-Content -Path $launcher -Encoding UTF8

  $me = "$env:USERDOMAIN\$env:USERNAME"
  $action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$launcher`""
  $trigger = New-ScheduledTaskTrigger -AtLogOn -User $me
  $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) -StartWhenAvailable
  $principal = New-ScheduledTaskPrincipal -UserId $me -LogonType Interactive -RunLevel Limited
  Register-ScheduledTask -TaskName $task -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Force | Out-Null
  Start-ScheduledTask -TaskName $task

  # An older version made a Tailscale restart task; Tailscale is no longer touched, so remove it if it is there.
  Unregister-ScheduledTask -TaskName $tsTask -Confirm:$false -ErrorAction SilentlyContinue

  # ---- Admin mode (Console tab): a helper that runs with administrator rights and does nothing until the phone sends the PIN ----
  # The PIN is hashed into a folder only administrators can read. Change it by running this installer again.
  New-Item -ItemType Directory -Force -Path $adminDir | Out-Null
  icacls $adminDir /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' | Out-Null
  $pinFile = Join-Path $adminDir 'pin.json'
  $prompt = if (Test-Path $pinFile) { 'Admin PIN, 6 to 12 digits (press Enter to keep the current one)' } else { 'Choose an admin PIN, 6 to 12 digits (you type it on the phone to switch admin mode on)' }
  $secure = Read-Host $prompt -AsSecureString
  $plain = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure))
  if ($plain) {
    $plain | & $node (Join-Path $repo 'bin\set-pin.mjs')
    if ($LASTEXITCODE -ne 0) { throw 'The admin PIN must be 6 to 12 digits. Run Install.cmd again.' }
  } elseif (-not (Test-Path $pinFile)) {
    Write-Host 'No admin PIN set: Admin mode stays off until you run Install.cmd again and choose one.' -ForegroundColor Yellow
  }
  Stop-Admin
  $adminLauncher = Join-Path $dataDir 'admin-start.ps1'
  @"
`$ErrorActionPreference = 'SilentlyContinue'
`$env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
while (`$true) {
  & '$node' '$repo\bin\admin-agent.mjs'
  if (`$LASTEXITCODE -eq 0) { break }
  Start-Sleep 5
}
"@ | Set-Content -Path $adminLauncher -Encoding UTF8
  $aAction = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$adminLauncher`""
  $aPrincipal = New-ScheduledTaskPrincipal -UserId $me -LogonType Interactive -RunLevel Highest
  Register-ScheduledTask -TaskName $adminTask -Action $aAction -Trigger $trigger -Settings $settings -Principal $aPrincipal -Force | Out-Null
  Start-ScheduledTask -TaskName $adminTask

  # ---- Boot menu switch (Away tab): three locked administrator tasks (status, on, off) for the rEFInd menu. Optional: a failure only prints a note. ----
  & $node (Join-Path $repo 'bin\boot-setup.mjs')

  Write-Host 'Starting ...'
  $up = $false
  for ($i = 0; $i -lt 20 -and -not $up; $i++) {
    Start-Sleep -Milliseconds 750
    try { $up = (Invoke-WebRequest -UseBasicParsing "http://127.0.0.1:$port/health" -TimeoutSec 2).StatusCode -eq 200 } catch { }
  }
  if (-not $up) { throw "vibe-hub did not start. Look at $dataDir\hub.log" }
  Write-Host 'vibe-hub is running and starts by itself at every sign-in.' -ForegroundColor Green
  Write-Host ''
  & $node (Join-Path $repo 'bin\pair.mjs') 'My phone'
}
catch { Write-Host ''; Write-Host "Problem: $($_.Exception.Message)" -ForegroundColor Red }
finally { Write-Host ''; Read-Host 'Press Enter to close' | Out-Null }
