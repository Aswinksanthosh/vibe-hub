import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createLinuxActions, NAMES, parseMedia, parseSinks, steamUserFrom } from '../src/pc/linux-actions.mjs'

const STATUS = `PipeWire 'pipewire-0' [1.4.2]
Audio
 ├─ Devices:
 │      49. Built-in Audio                      [alsa]
 │
 ├─ Sinks:
 │      47. Built-in Audio Analog Stereo        [vol: 0.40]
 │  *   52. HDMI / DisplayPort 3                [vol: 1.00]
 │
 ├─ Sources:
 │  *   48. Microphone                          [vol: 1.00]
 │
Video
 ├─ Devices:
`
const VDF = '"users"\n{\n\t"76561198000000001"\n\t{\n\t\t"AccountName"\t"x"\n\t\t"PersonaName"\t"OldName"\n\t\t"MostRecent"\t"0"\n\t}\n\t"76561198000000002"\n\t{\n\t\t"PersonaName"\t"Aswin"\n\t\t"MostRecent"\t"1"\n\t}\n}'

function make({ platform = 'linux', recording = true } = {}) {
  const calls = []
  const sys = {
    read: (f) => ({ '/sys/class/dmi/id/product_name': 'TUF Gaming F15', '/sys/class/power_supply/BAT0/capacity': '64', '/sys/class/power_supply/BAT0/status': 'Discharging' })[f] ?? (f.endsWith('loginusers.vdf') ? VDF : null),
    ls: () => ['ADP0', 'BAT0'],
  }
  const run = async (file, args) => {
    calls.push([file, ...args])
    if (file === 'wpctl' && args[0] === 'status') return { ok: true, out: STATUS }
    if (file === 'pgrep') return { ok: recording, out: recording ? '11795' : '' }
    if (file === 'python3') return { ok: true, out: 'listening to /dev/input/event22 - Valve Software Steam Controller\nbutton pressed: code 64 from /dev/input/event22 Valve Software Steam Controller\ncheck finished\n' }
    if (file === 'ps') return { ok: true, out: ' 187\n' }
    if (file === 'playerctl') return { ok: true, out: 'Song\tBand\tPlaying\t5000000\t200000000' }
    return { ok: true, out: '' }
  }
  const msg = (message) => async (...a) => (calls.push(['x', ...a]), { message })
  const power = {
    status: async () => ({ supported: true, mode: { available: true, current: 'turbo' }, sleep: { available: true, minutes: 30 }, limit: { available: true, percent: 80, choices: [50, 60, 80, 100], setup: true } }),
    mode: async (k) => (calls.push(['power.mode', k]), { message: `mode ${k}` }),
    sleep: async (m) => (calls.push(['power.sleep', m]), { message: `sleep ${m}` }),
    limit: async (p) => (calls.push(['power.limit', p]), { message: `limit ${p}` }),
  }
  const lpc = {
    status: async () => ({ supported: true, volume: { available: true, percent: 40, muted: false }, apps: [{ id: 'steam' }, { id: 'bigpicture' }, { id: 'steam-close' }] }),
    power: async (a) => (calls.push(['lpc.power', a]), { message: `power ${a}` }),
    volume: async (a) => (calls.push(['lpc.volume', a]), { message: `vol ${a}` }),
    media: async (a) => (calls.push(['lpc.media', a]), { message: `media ${a}` }),
    app: async (id) => (calls.push(['lpc.app', id]), id === 'nope' ? { error: 'no' } : { message: `app ${id}` }),
  }
  void msg
  const launch = async (f, a) => (calls.push(['launch', f, ...a]), { ok: true })
  return { a: createLinuxActions({ run, power, lpc, launch, sys, home: '/home/x', hostname: () => 'bazzite', platform, version: '1.0', settleMs: 0 }), calls }
}

test('parsers: sound outputs, media line and the Steam user', () => {
  assert.deepEqual(parseSinks(STATUS), [{ id: 47, name: 'Built-in Audio Analog Stereo', current: false }, { id: 52, name: 'HDMI / DisplayPort 3', current: true }])
  assert.deepEqual(parseMedia('Song\tBand\tPlaying\t5000000\t200000000'), { title: 'Song', artist: 'Band', playing: true, pos: 5, end: 200 })
  assert.equal(parseMedia('\t\t\t\t'), null)
  assert.equal(steamUserFrom(VDF), 'Aswin')
  assert.equal(steamUserFrom(''), '')
})

test('only on Linux', () => assert.equal(make({ platform: 'win32' }).a, null))

test('info has the same shape the Windows page reads', async () => {
  const i = await make().a.info()
  assert.equal(i.os, 'linux')
  assert.equal(i.name, 'bazzite')
  assert.equal(i.model, 'TUF Gaming F15')
  assert.deepEqual(i.battery, { percent: 64, onBattery: true })
  assert.deepEqual(i.volume, { level: 40, muted: false })
  assert.equal(i.mode, 'gaming')
  assert.deepEqual(i.timers, { screen: null, sleep: 30 })
  assert.ok(i.timerChoices.sleep.includes(300))
  assert.deepEqual(i.outputs, ['Built-in Audio Analog Stereo', 'HDMI / DisplayPort 3'])
  assert.deepEqual(i.apps, ['Steam', 'Big Picture (laptop screen)'])
  assert.equal(i.steam.user, 'Aswin')
  assert.deepEqual(i.charge, { percent: 80, choices: [50, 60, 80, 100], setup: true })
  for (const k of ['games', 'gameArt', 'buttons', 'favorites', 'customGames', 'headphones', 'btConnected']) assert.deepEqual(i[k], [], k)
  assert.equal((await make().a.header()).name, 'bazzite')
  assert.equal((await make().a.media()).title, 'Song')
})

test('actions map to the fixed helpers and check their argument', async () => {
  const { a, calls } = make()
  assert.equal(await a.run('mode_gaming'), 'mode turbo')
  assert.equal(await a.run('mode_saver'), 'mode saver')
  assert.equal(await a.run('timer_set', 'sleep:300'), 'sleep 300')
  await assert.rejects(a.run('timer_set', 'screen:10'), /not available/)
  await assert.rejects(a.run('timer_set', 'sleep;reboot'), /Pick one/)
  assert.equal(await a.run('limit_set', '60'), 'limit 60')
  await assert.rejects(a.run('limit_set', '60; id'), /Pick one/)
  assert.equal(await a.run('sleep'), 'power sleep')
  assert.equal(await a.run('shutdown'), 'power shutdown')
  assert.equal(await a.run('volume_up'), 'vol up')
  assert.equal(await a.run('media_next'), 'media next')
  assert.equal(await a.run('volume_set', '55'), 'Volume 55%.')
  assert.deepEqual(calls.find((c) => c[0] === 'wpctl' && c[1] === 'set-volume'), ['wpctl', 'set-volume', '@DEFAULT_AUDIO_SINK@', '55%'])
  for (const bad of ['101', '5; id', '', '-1', '1e2']) await assert.rejects(a.run('volume_set', bad), /whole number/, bad)
  assert.equal(await a.run('mute_set', 'on'), 'Muted.')
  await assert.rejects(a.run('mute_set', 'maybe'), /on or off/)
  assert.equal(await a.run('audio_set', 'hdmi / displayport 3'), 'Sound now plays on HDMI / DisplayPort 3.')
  assert.deepEqual(calls.find((c) => c[1] === 'set-default'), ['wpctl', 'set-default', '52'])
  await assert.rejects(a.run('audio_set', '52; id'), /not available/)
  assert.equal(await a.run('app', 'Steam'), 'app steam')
  await assert.rejects(a.run('app', '/bin/sh'), /not in the list/)
  assert.equal(await a.run('steam_bigpicture'), 'Opening Big Picture.')
  assert.deepEqual(calls.find((c) => c[0] === 'launch'), ['launch', 'steam', 'steam://open/bigpicture'])
})

test('what Linux does not have yet says so, and unknown actions are refused', async () => {
  const { a } = make()
  await assert.rejects(a.run('screen_off'), /not available/)
  await assert.rejects(a.run('bt_connect', 'x'), /not available on Linux/)
  await assert.rejects(a.run('window_close', 'x'), /not available on Linux/)
  assert.match(await a.run('shutdown_cancel'), /Nothing is waiting/)
  assert.match(await a.run('status'), /bazzite/)
  assert.ok(NAMES.includes('limit_set') && !NAMES.includes('bt_connect') && !NAMES.includes('window_close'), 'the server accepts only these names')
})

test('the clipboard is read and written through Klipper with fixed arguments (the text is one argument)', async () => {
  const calls = []
  const run = async (file, args) => {
    calls.push([file, ...args])
    if (args.includes('getClipboardContents')) return { ok: true, out: JSON.stringify({ type: 's', data: ['hello; rm -rf /'] }) }
    return { ok: true, out: '' }
  }
  const a = createLinuxActions({ platform: 'linux', run, sys: { read: () => null, ls: () => [] }, home: '/h', hostname: () => 'x' })
  assert.equal(await a.clipboardGet(), 'hello; rm -rf /')
  assert.match(await a.clipboardSet('a $(b)'), /Copied 6 characters/)
  const set = calls.find((c) => c.includes('setClipboardContents'))
  assert.deepEqual(set.slice(0, 3), ['busctl', '--user', '--json=short'])
  assert.equal(set.at(-1), 'a $(b)')
  await assert.rejects(a.clipboardSet(''), /nothing to copy/)
  await assert.rejects(a.clipboardSet('x'.repeat(2001)), /too long/)
})

test('the clipboard says plainly when Klipper is not there (Gaming Mode)', async () => {
  const a = createLinuxActions({ platform: 'linux', run: async () => ({ ok: false, out: '' }), sys: { read: () => null, ls: () => [] }, home: '/h', hostname: () => 'x' })
  await assert.rejects(a.clipboardGet(), /KDE desktop/)
})

test('clip_save runs the fixed script with a fixed 300 seconds and nothing from the phone', async () => {
  const { a, calls } = make()
  assert.ok(NAMES.includes('clip_save'))
  const msg = await a.run('clip_save', '1; rm -rf /')
  const c = calls.find((x) => x[0] === 'bash')
  assert.ok(c, 'bash was run')
  assert.match(c[1], /linux\/save-last-clip\.sh$/)
  assert.equal(c[2], '300')
  assert.equal(c.length, 3)
  assert.equal(typeof msg, 'string')
})

test('replay_save only accepts the fixed lengths and never passes other text on', async () => {
  const { a, calls } = make()
  assert.ok(NAMES.includes('replay_save'))
  await assert.rejects(a.run('replay_save', '1; rm -rf /'), /30 seconds/)
  assert.equal(calls.some((x) => /replay-save\.sh$/.test(x[1] || '')), false)
  for (const s of ['30', '60', '300', '600']) {
    const msg = await a.run('replay_save', s)
    const c = calls.filter((x) => x[0] === 'bash' && /replay-save\.sh$/.test(x[1])).pop()
    assert.equal(c[2], s)
    assert.equal(c.length, 3)
    assert.equal(typeof msg, 'string')
  }
})

test('the status says whether the instant-replay recorder is running (fixed program name)', async () => {
  const on = make({ recording: true })
  assert.equal((await on.a.info()).replay.on, true)
  assert.deepEqual(on.calls.find((c) => c[0] === 'pgrep'), ['pgrep', '-x', 'gpu-screen-reco'])
  assert.equal((await make({ recording: false }).a.info()).replay.on, false)
})

test('newestClip picks the newest .mp4 from a find listing and says how old it is', async () => {
  const { newestClip } = await import('../src/pc/linux-actions.mjs')
  const now = 1_000_000 * 1000
  const out = '999000.5 Old.mp4\n999900.25 Newest.mp4\n999500 notes.txt\ngarbage\n'
  assert.deepEqual(newestClip(out, now), { name: 'Newest.mp4', ageSec: 100 })
  assert.equal(newestClip('', now), null)
  assert.equal(newestClip(undefined, now), null)
})

test('replay_length only accepts 300 or 600 and runs the fixed script', async () => {
  const { a, calls } = make()
  assert.ok(NAMES.includes('replay_length'))
  await assert.rejects(a.run('replay_length', '45; rm -rf /'), /5 minutes or 10 minutes/)
  assert.equal(calls.some((x) => /replay-length\.sh$/.test(x[1] || '')), false)
  for (const s of ['300', '600']) {
    await a.run('replay_length', s)
    const c = calls.filter((x) => x[0] === 'bash' && /replay-length\.sh$/.test(x[1])).pop()
    assert.equal(c[2], s)
    assert.equal(c.length, 3)
  }
})

test('replaySecs reads the saved memory length and falls back to 5 minutes', async () => {
  const { replaySecs } = await import('../src/pc/linux-actions.mjs')
  assert.equal(replaySecs('REPLAY_SECS=600\nREPLAY_Q=medium\n'), 600)
  assert.equal(replaySecs('REPLAY_SECS=300\n'), 300)
  assert.equal(replaySecs('REPLAY_SECS=9999\n'), 300)
  assert.equal(replaySecs(''), 300)
  assert.equal(replaySecs(null), 300)
})

test('replay_power starts or stops only the fixed recorder unit', async () => {
  const { a, calls } = make()
  assert.ok(NAMES.includes('replay_power'))
  await assert.rejects(a.run('replay_power', 'on; rm -rf /'), /on or off/)
  assert.equal(calls.some((x) => x[0] === 'systemctl' && x.includes('vibehub-replay.service')), false)
  assert.match(await a.run('replay_power', 'on'), /Recorder on/)
  assert.deepEqual(calls.filter((x) => x[0] === 'systemctl').pop(), ['systemctl', '--user', 'start', 'vibehub-replay.service'])
  assert.match(await a.run('replay_power', 'off'), /Recorder off/)
  assert.deepEqual(calls.filter((x) => x[0] === 'systemctl').pop(), ['systemctl', '--user', 'stop', 'vibehub-replay.service'])
})

test('replay_power says so when the recorder stops right after it started', async () => {
  const { a } = make({ recording: false })
  await assert.rejects(a.run('replay_power', 'on'), /stopped right away/)
})

test('replay_pad_test runs only the fixed listener script for 20 seconds and returns its lines', async () => {
  const { a, calls } = make()
  assert.ok(NAMES.includes('replay_pad_test'))
  const text = await a.run('replay_pad_test', '; rm -rf /')
  assert.match(text, /Valve Software Steam Controller/)
  const c = calls.find((x) => x[0] === 'python3')
  assert.deepEqual([c[0], c[2], c[3], c[4]], ['python3', '--test', '--seconds', '20'])
  assert.match(c[1], /linux\/replay-pad\.py$/)
})

test('record_start and record_stop run the fixed script with one fixed word and nothing else', async () => {
  const { a, calls } = make()
  assert.ok(NAMES.includes('record_start') && NAMES.includes('record_stop'))
  await a.run('record_start', '30; rm -rf /')
  await a.run('record_stop', 'anything')
  await a.run('record_restart', '../../etc')
  const c = calls.filter((x) => x[0] === 'bash' && /record-run\.sh$/.test(x[1]))
  assert.deepEqual(c.map((x) => x.slice(2)), [['start'], ['stop'], ['restart']])
})

test('recordState: a normal recording counts only while the recorder runs, and says for how long', async () => {
  const { recordState } = await import('../src/pc/linux-actions.mjs')
  const now = 1_700_000_100 * 1000
  assert.deepEqual(recordState('1700000000 1\n', true, now), { on: true, since: 100 })
  assert.deepEqual(recordState('1700000000 0', false, now), { on: false, since: 0 })
  assert.deepEqual(recordState(null, true, now), { on: false, since: 0 })
  assert.deepEqual(recordState('rm -rf /', true, now), { on: false, since: 0 })
})

test('record_settings accepts only five words from fixed lists and runs the fixed script', async () => {
  const { a, calls } = make()
  assert.ok(NAMES.includes('record_settings'))
  for (const bad of ['', '1080,30,7200,high', '4k,30,7200,high,game', '1080,30,7200,high,game; rm -rf /', '1080,144,7200,high,game', '1080,30,99,high,game', '1080,30,7200,ultra,game', '1080,30,7200,high,mic'])
    await assert.rejects(a.run('record_settings', bad), /not allowed/, bad)
  assert.equal(calls.some((x) => /record-settings\.sh$/.test(x[1] || '')), false)
  await a.run('record_settings', '720,60,1800,very_high,none')
  const c = calls.filter((x) => x[0] === 'bash' && /record-settings\.sh$/.test(x[1])).pop()
  assert.deepEqual(c.slice(2), ['720', '60', '1800', 'very_high', 'none'])
})

test('recordSettings reads the saved file and falls back to the defaults for anything else', async () => {
  const { recordSettings } = await import('../src/pc/linux-actions.mjs')
  assert.deepEqual(recordSettings('REC_RES=1080\nREC_FPS=60\nREC_LIMIT=3600\nREC_Q=medium\nREC_SOUND=none\n'), { res: '1080', fps: '60', limit: '3600', quality: 'medium', sound: 'none' })
  assert.deepEqual(recordSettings('REC_RES=8k\nREC_FPS=$(reboot)\n'), { res: 'screen', fps: '30', limit: '7200', quality: 'high', sound: 'game' })
  assert.deepEqual(recordSettings(null), { res: 'screen', fps: '30', limit: '7200', quality: 'high', sound: 'game' })
})

test('the status says how long the instant-replay recorder has been running, from its own process age', async () => {
  const on = make({ recording: true })
  assert.equal((await on.a.info()).replay.since, 187)
  assert.deepEqual(on.calls.find((c) => c[0] === 'ps'), ['ps', '-o', 'etimes=', '-p', '11795'])
  const off = make({ recording: false })
  assert.equal((await off.a.info()).replay.since, 0)
  assert.equal(off.calls.some((c) => c[0] === 'ps'), false)
})
