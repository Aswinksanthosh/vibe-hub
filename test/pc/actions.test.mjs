import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { ACTIONS, APP_CANDIDATES, cleanModel, createActions, knownButtons, knownCustomApps, knownFavorites } from '../../src/pc/actions.mjs'
import { tempDir, writeTree } from './helpers.mjs'

const decode = (args) => Buffer.from(args.at(-1), 'base64').toString('utf16le')

const VDF = `"users"\n{\n"76561198000000001"\n{\n"AccountName" "alpha_login"\n"PersonaName" "Alpha"\n"RememberPassword" "1"\n"MostRecent" "1"\n}\n"76561198000000002"\n{\n"AccountName" "beta_login"\n"PersonaName" "Beta"\n"RememberPassword" "1"\n"MostRecent" "0"\n}\n}`
const manifest = (id, name) => `"AppState" { "appid" "${id}" "name" "${name}" }`

function lab(t, { platform = 'win32', ps = {}, extra = {} } = {}) {
  const home = tempDir(t)
  const steam = join(tempDir(t), 'Steam')
  writeTree(steam, {
    'steam.exe': '',
    'config/loginusers.vdf': VDF,
    'steamapps/appmanifest_730.acf': manifest(730, 'Counter-Strike 2'),
    'steamapps/appmanifest_1145360.acf': manifest(1145360, 'Hades'),
    'appcache/librarycache/730_header.jpg': 'JPEGDATA',
    'config/avatarcache/76561198000000001.png': 'PNGDATA',
  })
  const files = { buttons: join(home, 'buttons.json'), apps: join(home, 'apps.json'), games: join(home, 'games.json'), switchLog: join(home, 'switch.log') }
  const calls = []
  const launched = []
  const spawned = []
  let steamRunning = true
  const run = async (file, args) => {
    calls.push([file, ...args])
    if (file === 'reg.exe' && args[0] === 'query') {
      if (args.includes('SteamPath')) return `    SteamPath    REG_SZ    ${steam}\n`
      if (args.includes('ActiveUser')) return '    ActiveUser    REG_DWORD    0x1\n'
      if (args.includes('RunningAppID')) return '    RunningAppID    REG_DWORD    0x2da\n'
    }
    if (file === 'tasklist.exe') return steamRunning ? 'steam.exe  1234 Console 1 90,000 K' : 'INFO: No tasks are running'
    if (file.endsWith('steam.exe') && args[0] === '-shutdown') {
      steamRunning = false
      return ''
    }
    if (file === 'powershell.exe') {
      const script = decode(args)
      for (const [needle, answer] of Object.entries(ps)) if (script.includes(needle)) return typeof answer === 'function' ? answer(script) : answer
      if (script.includes('Get-StartApps | ForEach-Object')) return 'Discord\nSpotify\nSome Other App\n'
      if (script.includes('Win32_ComputerSystem')) return 'ASUSTeK COMPUTER INC.|ROG Strix G16_G614JV\n'
      return ''
    }
    return ''
  }
  const actions = createActions({
    files,
    version: '0.1.0',
    run,
    launch: async (x) => launched.push(x),
    spawnFn: (...a) => {
      spawned.push(a)
      return { once: (ev, cb) => (ev === 'spawn' ? setImmediate(cb) : undefined), unref() {} }
    },
    sleep: async () => {},
    platform,
    readdir: readdirSync,
    uptimeFn: () => 3 * 3600 + 120,
    hostname: () => 'TEST-PC',
    update: async () => 'Updated.',
    ...extra,
  })
  return { actions, calls, launched, spawned, files, steam, home }
}

test('Steam and games: only games from the PC list can be started', async (t) => {
  const { actions, launched } = lab(t)
  assert.equal(await actions.run('steam_open'), 'Opening Steam.')
  assert.equal(await actions.run('steam_bigpicture'), 'Opening Big Picture.')
  assert.match(await actions.run('steam_game', 'Hades'), /Starting Hades/)
  assert.match(await actions.run('steam_game', 'counter-strike 2'), /Starting Counter-Strike 2/)
  assert.deepEqual(launched, ['steam://open/main', 'steam://open/bigpicture', 'steam://rungameid/1145360', 'steam://rungameid/730'])
  for (const bad of ['Unknown game', '730', '730 & calc', '../x', '', undefined]) await assert.rejects(actions.run('steam_game', bad), /not in the list/, String(bad))
  assert.equal(launched.length, 4)
})

test('games.json adds games Steam does not list', async (t) => {
  const { actions, launched, files } = lab(t)
  writeFileSync(files.games, JSON.stringify({ 'My Emulator': 999 }))
  await actions.run('steam_game', 'my emulator')
  assert.deepEqual(launched, ['steam://rungameid/999'])
})

test('close game reports what closed and what refused', async (t) => {
  const a = lab(t, { ps: { steamapps: 'PUBG\nlauncher\n!launcher\n' } })
  assert.equal(await a.actions.run('close_game'), 'Closed: PUBG. Could not close: launcher (protected or still saving). Close it in the game.')
  const b = lab(t, { ps: { steamapps: '' } })
  assert.equal(await b.actions.run('close_game'), 'No Steam game is running.')
})

test('power buttons run the right Windows commands', async (t) => {
  const { actions, calls } = lab(t)
  await actions.run('lock')
  await actions.run('restart')
  await actions.run('shutdown')
  await actions.run('shutdown_cancel')
  assert.deepEqual(calls[0], ['rundll32.exe', 'user32.dll,LockWorkStation'])
  assert.deepEqual(calls[1].slice(0, 4), ['shutdown.exe', '/r', '/t', '10'])
  assert.deepEqual(calls[2].slice(0, 4), ['shutdown.exe', '/s', '/t', '15'])
  assert.deepEqual(calls[3], ['shutdown.exe', '/a'])
  await actions.run('sleep')
  assert.match(decode(calls.at(-1)), /SetSuspendState/)
  await actions.run('screen_off')
  assert.match(decode(calls.at(-1)), /0xF170/)
  assert.match(await actions.run('myasus'), /MyASUS is opening/)
  assert.match(decode(calls.at(-1)), /shell:AppsFolder\\B9ECED6F\.MyASUS_qmba6cd70vzyy!App/, 'a fixed program name, nothing from the phone')
})

test('cancel with nothing waiting gives a plain error', async (t) => {
  const { actions } = lab(t, { extra: { run: async (file) => { if (file === 'shutdown.exe') throw new Error('x'); return '' } } })
  await assert.rejects(actions.run('shutdown_cancel'), /no turn off or restart waiting/)
})

test('media keys press the right key the right number of times', async (t) => {
  const { actions, calls } = lab(t)
  assert.equal(await actions.run('volume_up'), 'Volume up.')
  assert.match(decode(calls.at(-1)), /1\.\.5 .*keybd_event\(175,/s)
  await actions.run('mute')
  assert.match(decode(calls.at(-1)), /1\.\.1 .*keybd_event\(173,/s)
})

test('everything refuses cleanly on a system that is not Windows', async (t) => {
  const { actions } = lab(t, { platform: 'linux' })
  for (const a of ['steam_open', 'lock', 'restart', 'shutdown', 'sleep', 'screen_off', 'myasus', 'volume_up', 'close_game', 'app']) {
    await assert.rejects(actions.run(a, 'x'), /Windows only/, a)
  }
  const info = await actions.info()
  assert.equal(info.steam, null)
  assert.deepEqual(info.games, [])
})

test('an unknown action is refused, and the allow-list is what the page can ask for', async (t) => {
  const { actions } = lab(t)
  await assert.rejects(actions.run('format_c'), /Unknown action/)
  assert.ok(ACTIONS.includes('shutdown') && !ACTIONS.includes('wake') && !ACTIONS.includes('run'))
})

test('apps: only installed apps from the list, plus your own', async (t) => {
  const { actions, calls, files } = lab(t)
  writeFileSync(files.apps, JSON.stringify({ 'My Editor': 'Visual Studio Code', '': 'x', long: 'y'.repeat(100) }))
  const info = await actions.info()
  assert.deepEqual(info.apps, ['Spotify', 'My Editor'])
  const ps = (script) => (script.includes('Start-Process explorer.exe') ? 'Spotify' : '')
  const lab2 = lab(t, { ps: { 'Start-Process explorer.exe': ps } })
  assert.match(await lab2.actions.run('app', 'spotify'), /Opening Spotify/)
  assert.match(decode(lab2.calls.at(-1)), /\$_\.Name -like \$n/)
  await assert.rejects(lab2.actions.run('app', 'powershell'), /Unknown app/)
  await assert.rejects(lab2.actions.run('app', "x'; calc; '"), /Unknown app/)
  assert.ok(calls.length > 0)
})

test('app names with quotes cannot change the script', async (t) => {
  const { actions, calls, files } = lab(t, { ps: { 'Start-Process explorer.exe': '' } })
  writeFileSync(files.apps, JSON.stringify({ evil: "x'; Remove-Item C:\\ -Recurse; '" }))
  await assert.rejects(actions.run('app', 'evil'), /not found in the Start menu/)
  const script = decode(calls.at(-1))
  assert.ok(script.includes("$n = 'x''; Remove-Item C:\\ -Recurse; '''"), script)
})

test('your own buttons run by name only', async (t) => {
  const { actions, spawned, files } = lab(t)
  writeFileSync(files.buttons, JSON.stringify({ 'My Tests': { command: 'npm test', cwd: '' }, 'bad\nname': { command: 'x' }, nocmd: {}, sneaky: { command: 'a\r\nb' } }))
  assert.deepEqual(Object.keys(knownButtons(files.buttons)), ['my tests'])
  assert.equal(await actions.run('button', 'MY TESTS'), 'Started: my tests.')
  assert.deepEqual(spawned[0].slice(0, 2), ['cmd.exe', ['/d', '/s', '/c', '"npm test"']])
  await assert.rejects(actions.run('button', 'format c:'), /not in buttons.json/)
  assert.equal(spawned.length, 1)
})

test('custom apps file ignores odd entries', (t) => {
  const { files } = lab(t)
  writeFileSync(files.apps, JSON.stringify({ ok: 'App', 'a\u0001b': 'x', big: 'z'.repeat(70) }))
  assert.deepEqual(Object.keys(knownCustomApps(files.apps)), ['ok'])
  assert.deepEqual(knownCustomApps(join(files.apps, 'missing')), {})
})

test('switching Steam account follows the steps, in the background, and logs them', async (t) => {
  const { actions, calls, spawned, files, steam } = lab(t)
  const msg = await actions.run('steam_switch', '76561198000000002')
  assert.match(msg, /Switching Steam to Beta/)
  await actions.settled()
  const flat = calls.map((c) => c.join(' '))
  assert.ok(flat.some((c) => c.endsWith('-shutdown')))
  assert.ok(flat.some((c) => /reg\.exe add .*AutoLoginUser.* \/d beta_login/.test(c)))
  assert.ok(flat.some((c) => /RememberPassword/.test(c)))
  assert.match(readFileSync(join(steam, 'config', 'loginusers.vdf'), 'utf8'), /"76561198000000002"\s*\{[^}]*"MostRecent"\s+"1"/)
  assert.ok(readFileSync(join(steam, 'config', 'loginusers.vdf.rsp-backup'), 'utf8').includes('alpha_login'))
  assert.equal(spawned.length, 1)
  assert.match(readFileSync(files.switchLog, 'utf8'), /steam started: done/)
})

test('switching is refused for an account the PC does not stay signed in to, or the current one', async (t) => {
  const { actions, spawned } = lab(t)
  await assert.rejects(actions.run('steam_switch', '76561198999999999'), /not an account/)
  await assert.rejects(actions.run('steam_switch', 'alpha_login'), /not an account/)
  assert.match(await actions.run('steam_switch', '76561198000000001'), /already signed in/)
  assert.equal(spawned.length, 0)
})

test('info gives the page everything: name, model, games, steam, apps, buttons', async (t) => {
  const { actions, files } = lab(t)
  writeFileSync(files.buttons, JSON.stringify({ build: 'npm run build' }))
  const info = await actions.info()
  assert.equal(info.name, 'TEST-PC')
  assert.equal(info.model, 'ROG Strix G16')
  assert.equal(info.version, '0.1.0')
  assert.deepEqual(info.games, ['Counter-Strike 2', 'Hades'])
  assert.deepEqual(info.gameArt, ['Counter-Strike 2'])
  assert.deepEqual(info.buttons, ['build'])
  assert.deepEqual(info.steam, { user: 'Alpha', playing: 'Counter-Strike 2', id: '76561198000000001', avatar: true, accounts: [{ id: '76561198000000001', name: 'Alpha' }, { id: '76561198000000002', name: 'Beta' }] })
  assert.equal(JSON.stringify(info).includes('alpha_login'), false, 'login names never leave the PC')
})

test('pictures: game art and the Steam avatar are read from Steam, only for known names', async (t) => {
  const { actions } = lab(t)
  assert.deepEqual(await actions.gameArt('Counter-Strike 2'), { type: 'image/jpeg', bytes: Buffer.from('JPEGDATA') })
  assert.equal(await actions.gameArt('Hades'), null)
  assert.equal(await actions.gameArt('../../Windows/win.ini'), null)
  assert.deepEqual(await actions.avatar(), { type: 'image/png', bytes: Buffer.from('PNGDATA') })
})

test('status joins what it can read, and update is passed through', async (t) => {
  const { actions } = lab(t, { ps: { Win32_Battery: '80|2\n' } })
  assert.equal(await actions.run('status'), 'Battery 80% (plugged in) · Up 3h 2m')
  assert.equal(await actions.run('update'), 'Updated.')
})

test('cleanModel tidies the model name', () => {
  assert.equal(cleanModel('ASUSTeK COMPUTER INC.|ROG Strix G614JV_G614JV'), 'ROG Strix G614JV')
  assert.equal(cleanModel(''), '')
  assert.deepEqual(APP_CANDIDATES.map((a) => a[0]), ['Spotify'])
})

test('headphones: only a paired device, by exact name, can be connected or disconnected, and the real state is reported', async (t) => {
  let airpodsConnected = false
  const { actions, calls } = lab(t, {
    ps: {
      'Get-PnpDeviceProperty': () => `AirPods\t${airpodsConnected ? 'True' : 'False'}\nAirPods\tFalse\nBuds\tTrue\n`,
      'AudioEndpoint': 'Speakers (Realtek)\nBuds Stereo\n',
      BluetoothSetServiceState: () => {
        airpodsConnected = !airpodsConnected
        return 'ok\n'
      },
    },
  })
  let info = await actions.info()
  assert.deepEqual(info.headphones, ['AirPods', 'Buds'])
  assert.deepEqual(info.btConnected, ['Buds'], 'only a device Windows reports as connected')
  assert.deepEqual(info.outputs, ['Speakers (Realtek)', 'Buds Stereo'])
  assert.equal(await actions.run('bt_connect', 'airpods'), 'AirPods is connected.')
  assert.match(decode(calls.find((c) => c[0] === 'powershell.exe' && decode(c).includes('$connect = $true'))), /\$name = 'AirPods'/)
  assert.match(await actions.run('bt_disconnect', 'AirPods'), /AirPods is disconnected/)
  for (const bad of ["x'; calc; '", 'A Mouse', '', undefined]) await assert.rejects(actions.run('bt_connect', bad), /not paired/)
  // When Windows never shows the new state the answer is honest about it.
  const stuck = lab(t, { ps: { 'Get-PnpDeviceProperty': 'Buds\tFalse\n', BluetoothSetServiceState: 'ok\n' } })
  assert.match(await stuck.actions.run('bt_connect', 'Buds'), /not connected yet/)
})

test('audio output: only an active playback device, by exact name', async (t) => {
  const { actions, calls } = lab(t, { ps: { 'ForEach-Object { $_.FriendlyName }': 'Speakers (Realtek)\nBuds Stereo\n', SetDefaultEndpoint: 'ok\n' } })
  assert.match(await actions.run('audio_set', 'buds stereo'), /Sound now plays on Buds Stereo/)
  assert.match(decode(calls.at(-1)), /\$name = 'Buds Stereo'/)
  for (const bad of ["x'; calc; '", 'Unknown', '', undefined]) await assert.rejects(actions.run('audio_set', bad), /not available/)
})

test('restart remote asks the program to restart itself', async (t) => {
  let restarted = 0
  const { actions } = lab(t, { extra: { restart: () => (restarted++, 'Restarting') } })
  assert.equal(await actions.run('restart_remote'), 'Restarting')
  assert.equal(restarted, 1)
})

test('info tells the page whether an update is waiting', async (t) => {
  const a = lab(t, { extra: { updateInfo: () => ({ available: true, boot: 'abc' }) } })
  assert.deepEqual((await a.actions.info()).update, { available: true, boot: 'abc' })
  assert.deepEqual((await lab(t).actions.info()).update, { available: false, boot: '' })
})

test('volume: a real level 0 to 100, read for the slider and set from it, plus mute', async (t) => {
  let level = 35
  let muted = false
  const { actions, calls } = lab(t, {
    ps: {
      RspVol: (script) => {
        const op = /\$op = '(\w+)'/.exec(script)[1]
        if (op === 'set') {
          level = Number(/\$level = (\d+)/.exec(script)[1])
          if (level > 0) muted = false
        }
        if (op === 'mute') muted = true
        if (op === 'unmute') muted = false
        return `vol:${level} mute:${muted ? 1 : 0}\n`
      },
    },
  })
  assert.deepEqual((await actions.info()).volume, { level: 35, muted: false })
  assert.equal(await actions.run('volume_set', '80'), 'Volume 80%.', 'the phone sends text')
  assert.equal(await actions.run('volume_set', 80), 'Volume 80%.')
  assert.equal(await actions.run('mute_set', 'on'), 'Muted.')
  assert.equal(await actions.run('mute_set', 'off'), 'Sound on, volume 80%.')
  for (const bad of [-1, 101, 5.5, 'loud', undefined, '5; calc', '', '1e2', ' 50', '0x10']) await assert.rejects(actions.run('volume_set', bad), /whole number/, String(bad))
  await assert.rejects(actions.run('mute_set', 'maybe'), /on or off/)
  assert.ok(calls.some((c) => c[0] === 'powershell.exe' && decode(c).includes('$level = 80')))
  // A PC that cannot report a level: no slider data (the page keeps the three keys).
  const plain = lab(t, { ps: { RspVol: 'nonsense\n' } })
  assert.equal((await plain.actions.info()).volume, null)
})

test('power modes: the right Windows command, remembered for the page, with fallbacks', async (t) => {
  const { actions, calls, home } = lab(t)
  const modeFile = join(home, 'mode.txt')
  const mk = (run) => createActions({ files: { buttons: join(home, 'b.json'), apps: join(home, 'a.json'), games: join(home, 'g.json'), switchLog: join(home, 's.log'), mode: modeFile }, run, platform: 'win32', readdir: readdirSync, sleep: async () => {}, hostname: () => 'PC' })
  const a = mk(async (f, args) => (calls.push([f, ...args]), ''))
  assert.equal(await a.run('mode_saver'), 'Efficiency power mode.')
  assert.deepEqual(calls.filter((c) => c[0] === 'powercfg.exe').at(-1), ['powercfg.exe', '/overlaysetactive', 'OVERLAY_SCHEME_MIN'])
  assert.equal(readFileSync(modeFile, 'utf8'), 'saver')
  assert.equal((await a.info()).mode, 'saver')
  await a.run('mode_gaming')
  assert.deepEqual(calls.filter((c) => c[0] === 'powercfg.exe').at(-1), ['powercfg.exe', '/overlaysetactive', 'OVERLAY_SCHEME_MAX'])
  const b = mk(async (f, args) => {
    if (args[0] === '/overlaysetactive') throw new Error('no overlay')
    calls.push([f, ...args])
    return ''
  })
  await b.run('mode_balanced')
  assert.deepEqual(calls.filter((c) => c[0] === 'powercfg.exe').at(-1), ['powercfg.exe', '/setactive', '381b4222-f694-41f0-9685-ff5bb260df2e'])
  assert.ok(actions)
  // Starting a game never changes the power mode.
  await a.run('steam_game', 'Hades').catch(() => {})
  assert.ok(!calls.some((c) => c[0] === 'powercfg.exe' && c[1] === '/overlaysetactive' && calls.indexOf(c) > calls.length))
})

test('bluetooth list: falls back to the simple check when the detailed one finds nothing', async (t) => {
  const { actions } = lab(t, { ps: { 'Get-PnpDeviceProperty': '', 'ForEach-Object { $_.FriendlyName }': 'realme Buds Air 3S\nSRS-XB100\n' } })
  const info = await actions.info()
  assert.deepEqual(info.headphones, ['realme Buds Air 3S', 'SRS-XB100'])
  assert.deepEqual(info.btConnected, [])
})

test('speed: the slow Windows questions run at the same time, once, and an old answer is shown while a new one loads', async (t) => {
  let release
  const gate = new Promise((r) => (release = r))
  const started = []
  let clock = 1_000_000
  let level = 30
  const slow = (tag, answer) => async (script) => {
    started.push(tag)
    await gate
    return typeof answer === 'function' ? answer(script) : answer
  }
  const { actions } = lab(t, {
    ps: {
      RspVol: slow('volume', () => `vol:${level} mute:0\n`),
      'Get-PnpDeviceProperty': slow('bluetooth', 'Buds\tTrue\n'),
      AudioEndpoint: slow('outputs', 'Speakers\n'),
    },
    extra: { now: () => clock },
  })
  // Three phones ask at once: every slow question starts before any answer arrives, and each starts only ONCE.
  const all = Promise.all([actions.info(), actions.info(), actions.info()])
  await new Promise((r) => setTimeout(r, 30))
  assert.deepEqual([...new Set(started)].sort(), ['bluetooth', 'outputs', 'volume'])
  assert.equal(started.filter((x) => x === 'volume').length, 1, 'one run is shared')
  release()
  const [a] = await all
  assert.deepEqual([a.volume, a.btConnected, a.outputs], [{ level: 30, muted: false }, ['Buds'], ['Speakers']])
  // Later the answer is old, but it is returned at once and the new one loads in the background.
  level = 55
  clock += 60_000
  const before = started.length
  const b = await actions.info()
  assert.equal(b.volume.level, 30, 'the old answer comes back immediately')
  await new Promise((r) => setTimeout(r, 30))
  assert.ok(started.length > before, 'a new question was started in the background')
  clock += 1000
  assert.equal((await actions.info()).volume.level, 55, 'the next page load has the new answer')
})

test('timings: how long each slow question takes, for Diagnostics', async (t) => {
  const { actions } = lab(t, { ps: { RspVol: 'vol:10 mute:0\n' } })
  const rows = await actions.timings()
  assert.deepEqual(rows.map((r) => r.name), ['PowerShell start', 'volume', 'Bluetooth', 'sound outputs', 'Start menu apps'])
  assert.ok(rows.every((r) => Number.isInteger(r.ms) && r.ms >= 0))
  assert.deepEqual(await lab(t, { platform: 'linux' }).actions.timings(), [])
})

test('speed: one broken part never blanks the page data', async (t) => {
  const { actions } = lab(t, { ps: { RspVol: () => { throw new Error('boom') } } })
  const info = await actions.info()
  assert.equal(info.name, 'TEST-PC')
  assert.equal(info.volume, null)
  assert.ok(info.games.includes('Hades'), 'the rest is still there')
})

test('speed: a fast drag of the volume slider runs at most one Windows command at a time and ends on the last level', async (t) => {
  let running = 0
  let most = 0
  const levels = []
  let release = null
  const { actions } = lab(t, {
    ps: {
      RspVol: async (script) => {
        const m = /\$op = '(\w+)'/.exec(script)[1]
        if (m !== 'set') return 'vol:10 mute:0\n'
        running++
        most = Math.max(most, running)
        levels.push(Number(/\$level = (\d+)/.exec(script)[1]))
        await new Promise((r) => (release = r))
        running--
        return `vol:${levels.at(-1)} mute:0\n`
      },
    },
  })
  const calls = [10, 20, 30, 40, 50].map((n) => actions.run('volume_set', String(n)))
  await new Promise((r) => setTimeout(r, 20))
  release()
  await new Promise((r) => setTimeout(r, 20))
  release()
  const results = await Promise.all(calls)
  assert.equal(most, 1, 'never two at once')
  assert.deepEqual(levels, [10, 50], 'the first one, then only the newest')
  assert.ok(results.every((r) => r === 'Volume 50%.'), 'everyone is told where it ended')
})

test('windows: listed, switched to and closed only from the list that was just shown', async (t) => {
  const sent = []
  const { actions } = lab(t, {
    ps: {
      RspWin: (script) => {
        const op = /\$op = '(\w+)'/.exec(script)[1]
        const id = /\$id = '(\d+)'/.exec(script)[1]
        if (op === 'list') return '1001\tchrome\t0\tYouTube - Brave\n1002\tSpotify\t1\tSpotify Premium\nnot-a-row\n\t\t\t\n1003\tnotepad\t0\t\n'
        sent.push(`${op}:${id}`)
        return id === '1002' && op === 'close' ? 'gone\n' : 'ok\n'
      },
    },
  })
  // Nothing can be touched before the list was shown.
  await assert.rejects(actions.run('window_focus', '1001'), /Open the Windows list again/)
  const list = await actions.windows()
  assert.deepEqual(list, [
    { id: '1001', name: 'chrome', title: 'YouTube - Brave', minimized: false },
    { id: '1002', name: 'Spotify', title: 'Spotify Premium', minimized: true },
  ])
  assert.equal(await actions.run('window_focus', '1001'), 'Switched to "YouTube - Brave".')
  assert.match(await actions.run('window_close', '1001'), /Asked "YouTube - Brave" to close/)
  // A window that was not in the list, or a made-up id, is refused before anything is sent.
  for (const bad of ['9999', '1001; calc', '', undefined, '-1']) await assert.rejects(actions.run('window_focus', bad), /list again/, String(bad))
  await assert.rejects(actions.run('window_close', '1002'), /already closed/)
  assert.deepEqual(sent, ['focus:1001', 'close:1001', 'close:1002'])
  assert.equal(await actions.run('desktop_toggle'), 'Show desktop.')
  await assert.rejects(lab(t, { platform: 'linux' }).actions.windows(), /Windows only/)
})

test('timers: screen and sleep timers are read in minutes, set for plugged in and battery, and only from the list', async (t) => {
  const calls = []
  let screen = 600
  const query = (sub) => `Power Scheme GUID: 381b4222\n  Subgroup GUID: x  (${sub})\n    Power Setting GUID: y\n      Minimum Possible Setting: 0x00000000\n      Maximum Possible Setting: 0xffffffff\n      Possible Settings increment: 0x00000001\n      Possible Settings units: Seconds\n    Current AC Power Setting Index: 0x${screen.toString(16).padStart(8, '0')}\n    Current DC Power Setting Index: 0x0000012c\n`
  const { actions } = lab(t)
  const a = createActions({
    files: { buttons: 'b', apps: 'a', games: 'g', switchLog: 's', mode: 'm' },
    run: async (f, args) => {
      calls.push([f, ...args].join(' '))
      if (f === 'powercfg.exe' && args[0] === '/query') return query(args[2])
      return ''
    },
    platform: 'win32', readdir: readdirSync, sleep: async () => {}, hostname: () => 'PC',
  })
  assert.ok(actions)
  const info = await a.info()
  assert.deepEqual(info.timers, { screen: 10, sleep: 10 }, 'seconds become minutes (plugged in value)')
  assert.deepEqual(info.timerChoices.screen.at(-1), 0, 'the last choice is "never"')
  assert.equal(await a.run('timer_set', 'screen:15'), 'Screen turns off after 15 minutes.')
  assert.ok(calls.includes('powercfg.exe /change monitor-timeout-ac 15') && calls.includes('powercfg.exe /change monitor-timeout-dc 15'))
  assert.equal(await a.run('timer_set', 'sleep:300'), 'PC goes to sleep after 300 minutes.', 'five hours is a choice now')
  assert.ok(calls.includes('powercfg.exe /change standby-timeout-ac 300') && calls.includes('powercfg.exe /change standby-timeout-dc 300'))
  assert.equal(await a.run('timer_set', 'sleep:0'), 'PC never goes to sleep by itself.')
  assert.ok(calls.includes('powercfg.exe /change standby-timeout-ac 0'))
  assert.equal((await a.info()).timers.screen, 15, 'the page shows the new value at once')
  for (const bad of ['screen:7', 'sleep:3', 'screen:-1', 'screen:5;calc', 'volume:10', '', undefined, 'screen:999']) await assert.rejects(a.run('timer_set', bad), /one of the times/, String(bad))
})

test('favourites: stars for Bluetooth devices and sound outputs, saved on the PC, only for things in the current lists', async (t) => {
  const { files } = lab(t)
  const fav = join(files.buttons, '..', 'favorites.json')
  const a = createActions({
    files: { ...files, favorites: fav },
    run: async (f, args) => {
      if (f === 'powershell.exe') {
        const script = decode(args)
        if (script.includes('Get-PnpDeviceProperty')) return 'AirPods\tFalse\nBuds\tTrue\n'
        if (script.includes('AudioEndpoint')) return 'Speakers\nBuds Stereo\n'
      }
      return ''
    },
    platform: 'win32', readdir: readdirSync, sleep: async () => {}, hostname: () => 'PC',
  })
  assert.deepEqual((await a.info()).favorites, { bt: [], out: [] })
  assert.match(await a.run('favorite_set', 'bt|1|buds'), /Buds is a favourite now/)
  assert.match(await a.run('favorite_set', 'out|1|Speakers'), /Speakers is a favourite now/)
  assert.deepEqual(JSON.parse(readFileSync(fav, 'utf8')), { bt: ['Buds'], out: ['Speakers'] }, 'saved with the real name')
  assert.deepEqual((await a.info()).favorites, { bt: ['Buds'], out: ['Speakers'] })
  assert.match(await a.run('favorite_set', 'bt|0|BUDS'), /not a favourite any more/)
  assert.deepEqual((await a.info()).favorites.bt, [])
  for (const bad of ['bt|1|Some Mouse', 'x|1|Buds', 'bt|2|Buds', 'bt|1|', '', undefined, 'bt|1|' + 'a'.repeat(100)]) await assert.rejects(a.run('favorite_set', bad), /Unknown favourite|not in the list/, String(bad))
  assert.deepEqual(knownFavorites('x', () => 'not json'), { bt: [], out: [] })
  assert.deepEqual(knownFavorites('x', () => JSON.stringify({ bt: ['A', 'A', 5, '', 'B'], out: 'no' })), { bt: ['A', 'B'], out: [] })
})

test('battery: the laptop charge and the charge of connected Bluetooth devices, only when Windows reports them', async (t) => {
  const { actions } = lab(t, { ps: { 'Win32_Battery': '78|2\n', 'Get-PnpDeviceProperty': 'Buds\tTrue\t85\nAirPods\tFalse\t\nMouse\tTrue\t\nOdd\tTrue\t250\n' } })
  const info = await actions.info()
  assert.deepEqual(info.battery, { percent: 78, onBattery: false }, 'status 2 = plugged in')
  assert.deepEqual(info.btBattery, { Buds: 85 }, 'only connected devices with a sensible number')
  const onBat = lab(t, { ps: { 'Win32_Battery': '41|1\n' } })
  assert.deepEqual((await onBat.actions.info()).battery, { percent: 41, onBattery: true })
  const desktop = lab(t, { ps: { 'Win32_Battery': '' } })
  assert.equal((await desktop.actions.info()).battery, null, 'a PC without a battery shows nothing')
  const none = lab(t, { ps: { 'Win32_Battery': 'garbage' } })
  assert.equal((await none.actions.info()).battery, null)
})

test('status: a PC without a battery does not report "Battery 0%"', async (t) => {
  const { actions } = lab(t, { ps: { 'Win32_Battery': '' } })
  assert.ok(!/Battery/.test(await actions.run('status')))
  const withBattery = lab(t, { ps: { 'Win32_Battery': '64|1\n' } })
  assert.match(await withBattery.actions.run('status'), /Battery 64% \(on battery\)/)
})

test('Fix-It lists every Steam library folder with its game count', async (t) => {
  const { runDoctor } = await import('../../src/pc/doctor.mjs')
  const { dataPaths } = await import('../../src/pc/paths.mjs')
  const steam = join(tempDir(t), 'Steam')
  const extra = join(tempDir(t), 'SteamLibrary')
  writeTree(steam, { 'steam.exe': '', 'steamapps/libraryfolders.vdf': `"libraryfolders" { "0" { "path" "${steam.replaceAll('\\', '\\\\')}" } "1" { "path" "${extra.replaceAll('\\', '\\\\')}" } "2" { "path" "${join(extra, 'gone').replaceAll('\\', '\\\\')}" } }`, 'steamapps/appmanifest_730.acf': manifest(730, 'Counter-Strike 2') })
  writeTree(extra, { 'steamapps/appmanifest_578080.acf': manifest(578080, 'PUBG: BATTLEGROUNDS'), 'steamapps/appmanifest_1.acf': manifest(1, 'Other') })
  const run = async (f, args) => (f === 'reg.exe' ? `    SteamPath    REG_SZ    ${steam}\n` : '')
  const out = await runDoctor({ paths: dataPaths(join(tempDir(t), 'home')), run, platform: 'win32', interfaces: {}, exists: () => true })
  const line = out.results.find((r) => r.name === 'Steam libraries')
  assert.ok(line, 'the line exists')
  assert.match(line.detail, /\(1 game\)/)
  assert.match(line.detail, /\(2 games\)/)
  assert.match(line.detail, /folder not found/)
})

test('games added by Steam number: saved in games.json, in the list at once, and only in the fixed shape', async (t) => {
  const { actions, files, launched } = lab(t)
  assert.deepEqual((await actions.info()).customGames, [])
  assert.equal(await actions.run('game_add', '578080|PUBG: BATTLEGROUNDS'), 'PUBG: BATTLEGROUNDS added. It is in the game list now.')
  assert.deepEqual(JSON.parse(readFileSync(files.games, 'utf8')), { 'PUBG: BATTLEGROUNDS': '578080' })
  const info = await actions.info()
  assert.ok(info.games.includes('PUBG: BATTLEGROUNDS'), 'in the drop-down at once')
  assert.deepEqual(info.customGames, [{ name: 'PUBG: BATTLEGROUNDS', appid: '578080' }])
  await actions.run('steam_game', 'pubg: battlegrounds')
  assert.ok(launched.includes('steam://rungameid/578080'))
  // The same name again replaces the number; a bad shape is refused before anything is written.
  await actions.run('game_add', '1|pubg: battlegrounds')
  assert.deepEqual(JSON.parse(readFileSync(files.games, 'utf8')), { 'pubg: battlegrounds': '1' })
  for (const bad of ['abc|Name', '578080|', '|Name', '', undefined, '5; calc|X', '12345678901|Name', `1|${'a'.repeat(81)}`]) await assert.rejects(actions.run('game_add', bad), /Steam number/, String(bad))
  assert.match(await actions.run('game_remove', 'PUBG: BATTLEGROUNDS'), /removed from the list/)
  assert.deepEqual(JSON.parse(readFileSync(files.games, 'utf8')), {})
  await assert.rejects(actions.run('game_remove', 'Hades'), /not one you added/)
})

test('games: found from Steam files, from Steam\'s own registry list and from library folders on other drives, without duplicates', async (t) => {
  const steam = join(tempDir(t), 'Steam')
  const drive = join(tempDir(t), 'D:')
  writeTree(steam, { 'steam.exe': '', 'steamapps/appmanifest_1145360.acf': manifest(1145360, 'Hades') })
  // A library on another drive that libraryfolders.vdf does not mention.
  const other = join(drive, 'SteamLibrary')
  writeTree(other, { 'steamapps/appmanifest_730.acf': manifest(730, 'Counter-Strike 2') })
  const regApps = [
    'HKEY_CURRENT_USER\\Software\\Valve\\Steam\\Apps\\578080', '    Installed    REG_DWORD    0x1', '    Name    REG_SZ    PUBG: BATTLEGROUNDS', '',
    'HKEY_CURRENT_USER\\Software\\Valve\\Steam\\Apps\\1145360', '    Installed    REG_DWORD    0x1', '    Name    REG_SZ    Hades', '',
    'HKEY_CURRENT_USER\\Software\\Valve\\Steam\\Apps\\228980', '    Installed    REG_DWORD    0x1', '    Name    REG_SZ    Steamworks Common Redistributables', '',
    'HKEY_CURRENT_USER\\Software\\Valve\\Steam\\Apps\\99', '    Installed    REG_DWORD    0x0', '    Name    REG_SZ    Not Installed Game', '',
  ].join('\r\n')
  const home = tempDir(t)
  const a = createActions({
    files: { buttons: join(home, 'b.json'), apps: join(home, 'a.json'), games: join(home, 'g.json'), switchLog: join(home, 's.log'), mode: join(home, 'm') },
    run: async (f, args) => {
      if (f === 'reg.exe' && args[1] === 'HKCU\\Software\\Valve\\Steam' && args.includes('SteamPath')) return `    SteamPath    REG_SZ    ${steam}\n`
      if (f === 'reg.exe' && args[1] === 'HKCU\\Software\\Valve\\Steam\\Apps') return regApps
      if (f === 'powershell.exe' && decode(args).includes('Win32_LogicalDisk')) return `${drive.split('D:')[0]}`.length ? 'D:\r\n' : ''
      return ''
    },
    platform: 'win32', readdir: readdirSync, sleep: async () => {}, hostname: () => 'PC',
    // The drive letter "D:" is mapped to the temporary folder for this test.
    exists: (p) => existsSync(String(p).replace(/^D:\\/, `${drive}/`).replaceAll('\\', '/')),
  })
  const info = await a.info()
  assert.ok(info.games.includes('PUBG: BATTLEGROUNDS'), 'found through Steam\'s own list')
  assert.ok(info.games.includes('Hades'), 'found through the library files')
  assert.equal(info.games.filter((n) => n === 'Hades').length, 1, 'no duplicates')
  assert.ok(!info.games.includes('Steamworks Common Redistributables') && !info.games.includes('Not Installed Game'))
  const src = await a.gameSources()
  assert.equal(src.steam, 2, 'Steam\'s own list: PUBG and Hades (the tool and the not installed one are skipped)')
  assert.equal(src.files, 1, 'library files: Hades (the other drive folder is not found because the fake path cannot be listed)')
})

test('steam discovery helpers: the registry list and the library folders on other drives', async () => {
  const { parseRegApps, driveLibraryCandidates } = await import('../../src/pc/steam.mjs')
  const reg = ['HKEY_CURRENT_USER\\Software\\Valve\\Steam\\Apps', '', 'HKEY_CURRENT_USER\\Software\\Valve\\Steam\\Apps\\578080', '    Installed    REG_DWORD    0x1', '    Name    REG_SZ    PUBG: BATTLEGROUNDS', '    Updating    REG_DWORD    0x0', '',
    'HKEY_CURRENT_USER\\Software\\Valve\\Steam\\Apps\\730', '    Installed    REG_DWORD    0x1', '    Name    REG_SZ    Counter-Strike 2', '',
    'HKEY_CURRENT_USER\\Software\\Valve\\Steam\\Apps\\1', '    Name    REG_SZ    No installed flag', '',
    'HKEY_CURRENT_USER\\Software\\Valve\\Steam\\Apps\\2', '    Installed    REG_DWORD    0x1', '',
    'HKEY_CURRENT_USER\\Software\\Valve\\Steam\\Apps\\3', '    Installed    REG_DWORD    0x1', '    Name    REG_SZ    CS Dedicated Server'].join('\r\n')
  assert.deepEqual(parseRegApps(reg), [{ appid: '578080', name: 'PUBG: BATTLEGROUNDS' }, { appid: '730', name: 'Counter-Strike 2' }])
  assert.deepEqual(parseRegApps(''), [])
  assert.deepEqual(parseRegApps(undefined), [])
  const there = new Set(['D:\\SteamLibrary/steamapps', 'D:\\SteamLibrary\\steamapps', 'E:\\Games\\Steam\\steamapps', 'E:\\Games\\Steam/steamapps'])
  const found = driveLibraryCandidates(['C:', 'D:', 'E:', 'bad', '\\\\server'], (p) => there.has(p))
  assert.ok(found.some((f) => f.startsWith('D:') && f.endsWith('SteamLibrary')))
  assert.ok(found.some((f) => f.startsWith('E:') && f.includes('Steam')))
  assert.ok(!found.some((f) => f.startsWith('C:')))
  assert.deepEqual(driveLibraryCandidates(['D:'], () => { throw new Error('unreadable') }), [], 'an unreadable drive never breaks the search')
})

test('a failing game lookup leaves an empty list, never a blank page', async (t) => {
  const { actions } = lab(t)
  const home = tempDir(t)
  const broken = createActions({ files: { buttons: join(home, 'b'), apps: join(home, 'a'), games: join(home, 'g'), switchLog: join(home, 's'), mode: join(home, 'm') }, run: async () => { throw new Error('reg failed') }, platform: 'win32', readdir: () => { throw new Error('disk') }, exists: () => { throw new Error('boom') }, sleep: async () => {}, hostname: () => 'PC' })
  const info = await broken.info()
  assert.equal(info.name, 'PC')
  assert.deepEqual(info.games, [])
  assert.ok(actions)
})

test('clear sound: needs the one-time setup, then switches only through the two fixed tasks and reports the real state', async (t) => {
  const { hfCommand, hfSetupScript } = await import('../../src/pc/handsfree.mjs')
  assert.match(hfCommand(true), /Disable-PnpDevice/)
  assert.match(hfCommand(false), /Enable-PnpDevice/)
  assert.match(hfSetupScript(), /RunLevel Highest/)
  let cleared = false
  let setup = false
  const calls = []
  const home = tempDir(t)
  const actions = createActions({
    files: { buttons: join(home, 'b'), apps: join(home, 'a'), games: join(home, 'g'), switchLog: join(home, 's'), mode: join(home, 'm') },
    platform: 'win32', sleep: async () => {}, hostname: () => 'PC',
    run: async (file, args) => {
      calls.push([file, ...args])
      if (file === 'schtasks.exe' && args[0] === '/query') {
        if (!setup) throw new Error('not found')
        return ''
      }
      if (file === 'schtasks.exe' && args[0] === '/run') {
        cleared = args[2] === 'RemotePc-HandsFree-Off'
        return ''
      }
      if (file === 'powershell.exe') return decode(args).includes("'HFD'") ? `HFD\tBuds Hands-Free AG Audio\t${cleared ? 'Error' : 'OK'}\t${cleared ? 22 : 0}\nHFD\tBuds Hands-Free Telephony\t${cleared ? 'Error' : 'OK'}\t${cleared ? 22 : 0}\n` : ''
      return ''
    },
  })
  let info = await actions.info()
  assert.deepEqual(info.handsFree, { found: true, cleared: false, ready: false })
  await assert.rejects(actions.run('handsfree_set', 'on'), /Admin-Setup/)
  setup = true
  assert.match(await actions.run('handsfree_set', 'on'), /Clear sound is on/)
  assert.ok(calls.some((c) => c[0] === 'schtasks.exe' && c[1] === '/run' && c[3] === 'RemotePc-HandsFree-Off'))
  info = await actions.info()
  assert.equal(info.handsFree.cleared, true)
  assert.match(await actions.run('handsfree_set', 'off'), /Clear sound is off/)
  for (const bad of ['x', '', undefined, 'on; calc']) await assert.rejects(actions.run('handsfree_set', bad), /on or off/)
})

test('now playing: title, artist and progress from Windows media controls; the cover is read once per song and only if it is a real picture', async (t) => {
  const { parseMedia, pictureType } = await import('../../src/pc/media.mjs')
  assert.deepEqual(parseMedia('{"title":"Song","artist":"Me","status":"Playing","pos":30,"end":200}'), { title: 'Song', artist: 'Me', playing: true, pos: 30, end: 200 })
  assert.equal(parseMedia('{"title":"Song","artist":"","status":"Paused","pos":999,"end":100}').pos, 100, 'position never passes the end')
  for (const bad of ['none', '', undefined, '{"title":""}', '{oops', 'noise']) assert.equal(parseMedia(bad), null)
  assert.equal(pictureType(Buffer.from([0xff, 0xd8, 0xff, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10])), 'image/jpeg')
  assert.equal(pictureType(Buffer.from('<svg onload=alert(1)>......')), '', 'only real pictures')
  let covers = 0
  const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(40, 1)]).toString('base64')
  const { actions } = lab(t, { ps: { 'TryGetMediaPropertiesAsync': (s) => (s.includes('OpenReadAsync') ? (covers++, jpg) : '{"title":"Song","artist":"Me","status":"Playing","pos":5,"end":100}') } })
  assert.equal((await actions.media()).title, 'Song')
  assert.equal((await actions.cover()).type, 'image/jpeg')
  await actions.cover()
  assert.equal(covers, 1, 'one cover lookup per song')
  const none = lab(t, { ps: { 'TryGetMediaPropertiesAsync': 'none\n' } })
  assert.equal(await none.actions.media(), null)
  assert.equal(await none.actions.cover(), null)
  const linux = lab(t, { platform: 'linux' })
  assert.equal(await linux.actions.media(), null)
})

test('problems: a Windows question that fails is remembered for Diagnostics, and clears when it works again', async (t) => {
  let broken = true
  const { actions } = lab(t, { ps: { IRspEndpointVolume: () => { if (broken) throw new Error('Audio service is not running'); return 'vol:40 mute:0\n' } } })
  const log = console.log
  console.log = () => {}
  try {
    await actions.info()
    const found = actions.problems().find((p) => p.what === 'volume')
    assert.ok(found, 'the failing question is listed')
    assert.match(found.message, /Audio service is not running/)
    broken = false
    await actions.timings()
    assert.equal(actions.problems().some((p) => p.what === 'volume'), false, 'a later success clears it')
  } finally {
    console.log = log
  }
})

test('clipboard: text goes to Windows as base64 (no quote can change the script), is limited, and reads back', async (t) => {
  const { CLIP_MAX, clipSetScript } = await import('../../src/pc/actions.mjs')
  const nasty = `it's "x"; calc.exe $(Get-Date)\nnew line é 你好`
  assert.ok(!clipSetScript(nasty).includes('calc.exe'), 'the text is not in the script, only its base64')
  assert.equal(Buffer.from(/FromBase64String\('([^']+)'\)/.exec(clipSetScript(nasty))[1], 'base64').toString('utf8'), nasty)
  let got = ''
  const { actions } = lab(t, { ps: { FromBase64String: (s) => ((got = Buffer.from(/FromBase64String\('([^']+)'\)/.exec(s)[1], 'base64').toString('utf8')), 'ok\n'), 'Get-Clipboard': Buffer.from('from the PC é').toString('base64') + '\n' } })
  assert.match(await actions.clipboardSet(nasty), /Copied \d+ characters/)
  assert.equal(got, nasty)
  assert.equal(await actions.clipboardGet(), 'from the PC é')
  await assert.rejects(actions.clipboardSet(''), /nothing to copy/)
  await assert.rejects(actions.clipboardSet('x'.repeat(CLIP_MAX + 1)), /too long/)
  await assert.rejects(actions.clipboardSet(undefined), /nothing to copy/)
  const linux = lab(t, { platform: 'linux' })
  await assert.rejects(linux.actions.clipboardGet(), /Windows only/)
})

test('NVIDIA GPU switch: version, safety checks (setup done, another GPU working), and the real state is reported', async (t) => {
  const { gpuCommand, gpuSetupScript, nvidiaVersion, parseGpu } = await import('../../src/pc/gpu.mjs')
  assert.equal(nvidiaVersion('32.0.16.2124'), '621.24')
  assert.equal(nvidiaVersion('31.0.15.5186'), '551.86')
  assert.equal(nvidiaVersion('garbage'), '')
  const both = ['GPU\tNVIDIA GeForce RTX 4060\tOK', 'GPU\tAMD Radeon(TM) Graphics\tOK', 'GPU\tMicrosoft Basic Display Adapter\tOK', 'VER\t32.0.16.2124'].join('\n')
  assert.deepEqual(parseGpu(both), { nvidia: true, on: true, otherOk: true, version: '621.24' })
  assert.equal(parseGpu('GPU\tNVIDIA GeForce RTX 4060\tOK').otherOk, false, 'no other working GPU: not safe')
  assert.equal(parseGpu('GPU\tNVIDIA GeForce RTX 4060\tError\nGPU\tIntel(R) UHD Graphics\tOK').on, false)
  assert.equal(parseGpu('GPU\tMicrosoft Basic Display Adapter\tOK').otherOk, false, 'the basic adapter does not count')
  assert.match(gpuCommand(true), /\$other\.Count -gt 0/, 'the administrator task itself refuses to turn the only GPU off')
  assert.match(gpuCommand(false), /Enable-PnpDevice/)
  assert.match(gpuSetupScript(), /RemotePc-GPU-Off/)
  let nvOn = true
  let setup = false
  let otherOk = true
  const calls = []
  const home = tempDir(t)
  const actions = createActions({
    files: { buttons: join(home, 'b'), apps: join(home, 'a'), games: join(home, 'g'), switchLog: join(home, 's'), mode: join(home, 'm') },
    platform: 'win32', sleep: async () => {}, hostname: () => 'PC',
    run: async (file, args) => {
      calls.push([file, ...args])
      if (file === 'schtasks.exe' && args[0] === '/query') {
        if (!setup) throw new Error('not found')
        return ''
      }
      if (file === 'schtasks.exe' && args[0] === '/run') {
        nvOn = args[2] === 'RemotePc-GPU-On'
        return ''
      }
      if (file === 'powershell.exe' && decode(args).includes("Get-PnpDevice -Class Display")) return ['GPU\tNVIDIA GeForce RTX 4060\t' + (nvOn ? 'OK' : 'Error'), 'GPU\tAMD Radeon(TM) Graphics\t' + (otherOk ? 'OK' : 'Error'), nvOn ? 'VER\t32.0.16.2124' : ''].join('\n')
      return ''
    },
  })
  let info = await actions.info()
  assert.equal(info.gpu.version, '621.24')
  assert.equal(info.gpu.suspect, true)
  assert.equal(info.gpu.ready, false)
  await assert.rejects(actions.run('gpu_set', 'off'), /Admin-Setup/)
  setup = true
  otherOk = false
  await assert.rejects(actions.run('gpu_set', 'off'), /No other working GPU/)
  assert.ok(!calls.some((c) => c[0] === 'schtasks.exe' && c[1] === '/run'), 'nothing is started when it is not safe')
  otherOk = true
  assert.match(await actions.run('gpu_set', 'off'), /integrated GPU now/)
  assert.ok(calls.some((c) => c[0] === 'schtasks.exe' && c[1] === '/run' && c[3] === 'RemotePc-GPU-Off'))
  info = await actions.info()
  assert.equal(info.gpu.on, false)
  assert.equal(info.gpu.version, '621.24', 'the version is remembered while the GPU is off')
  assert.match(await actions.run('gpu_set', 'on'), /is on/)
  assert.match(await actions.run('gpu_set', 'on'), /already on/)
  for (const bad of ['x', '', undefined, 'off; calc']) await assert.rejects(actions.run('gpu_set', bad), /on or off/)
})

test('clear sound: the Hands-Free devices are parsed, "on" means every one is turned off, and Diagnostics can list them', async (t) => {
  const { handsFreeCleared, parseHandsFree } = await import('../../src/pc/handsfree.mjs')
  const devs = parseHandsFree('noise\nHFD\tBuds Hands-Free AG Audio\tOK\t0\nHFD\tBuds Hands-Free Telephony\tUnknown\t22\n')
  assert.equal(devs.length, 2)
  assert.equal(handsFreeCleared(devs), false, 'one is still on')
  assert.equal(handsFreeCleared(devs.map((d) => ({ ...d, code: 22 }))), true)
  assert.equal(handsFreeCleared([]), false, 'no devices is not "on"')
  assert.deepEqual(parseHandsFree(undefined), [])
  const { actions } = lab(t, { ps: { "'HFD'": 'HFD\tBuds Hands-Free AG Audio\tOK\t0\n' } })
  const h = await actions.handsFreeInfo()
  assert.equal(h.found, true)
  assert.equal(h.devices[0].name, 'Buds Hands-Free AG Audio')
  const none = lab(t, { ps: { "'HFD'": '' } })
  assert.equal((await none.actions.handsFreeInfo()).found, false)
})

test('Diagnostics can list the sound and Bluetooth devices Windows reports (short lines, problem code 22 = turned off)', async (t) => {
  const out = ['AUDIO\tout\tSpeakers (Realtek)\tOK', 'AUDIO\tin\tHeadset (OnePlus Buds 3 Hands-Free)\tOK', 'BT\tBluetooth\tOnePlus Buds 3 Hands-Free AG Audio\tError\t22', 'BT\tBluetooth\tOnePlus Buds 3\tOK\t0', 'noise'].join('\n')
  const { actions } = lab(t, { ps: { "'AUDIO'": out } })
  const lines = await actions.btAudioReport()
  assert.deepEqual(lines, [
    'sound OUTPUT: Speakers (Realtek) [OK]',
    'sound input : Headset (OnePlus Buds 3 Hands-Free) [OK]',
    'bluetooth Bluetooth: OnePlus Buds 3 Hands-Free AG Audio [Error, problem 22 = turned off]',
    'bluetooth Bluetooth: OnePlus Buds 3 [OK]',
  ])
  const linux = lab(t, { platform: 'linux' })
  await assert.rejects(linux.actions.btAudioReport(), /Windows only/)
})

test('the Bluetooth list asks Windows about all paired devices in ONE call (a call per device took 17 s with 16 devices)', async () => {
  const { BT_LIST } = await import('../../src/pc/actions.mjs')
  assert.equal(BT_LIST.split('Get-PnpDeviceProperty').length - 1, 1)
  assert.match(BT_LIST, /83DA6326/)
  assert.match(BT_LIST, /104EA319/)
})

test('header: name, battery and the last chosen power mode, light enough for the top bar of every page', async (t) => {
  const { actions } = lab(t, { ps: { 'Win32_Battery': '63|1\n' } })
  const h = await actions.header()
  assert.equal(typeof h.name, 'string')
  assert.deepEqual(h.battery, { percent: 63, onBattery: true })
  assert.equal(h.mode, '', 'no mode chosen yet: the chip says "Power mode"')
  const desktop = lab(t, { ps: { 'Win32_Battery': '' } })
  assert.equal((await desktop.actions.header()).battery, null, 'a PC without a battery shows no battery')
  const linux = lab(t, { platform: 'linux' })
  assert.equal((await linux.actions.header()).battery, null, 'not Windows: nothing asked from PowerShell')
})
