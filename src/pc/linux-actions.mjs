/**
 * The Linux (Bazzite) engine behind the SAME Remote PC page as on Windows: it returns the same data shapes as src/pc/actions.mjs
 * (info, header, run, media ...), so src/web/pc.js draws the same cards. Step 1 covers: top bar (name, battery), player bar, volume and
 * sound output, power mode + sleep timer + charge limit, power buttons, Steam and a few apps. The Windows-only parts (Bluetooth, window list,
 * games list, your own buttons and app list) are left out and their cards stay hidden.
 *
 * Safety is the same as everywhere in the hub: the phone sends a word from a fixed list (an action name) and maybe one short argument that is
 * CHECKED against a fixed list or a number range, never used as a path or a command. Every command is a fixed one (wpctl, playerctl,
 * powerprofilesctl, systemctl, steam, gtk-launch); power, sleep timer and charge limit reuse src/power.mjs and src/linuxpc.mjs.
 * Untested on a real Bazzite (only with pretend commands and files).
 */
import { readFileSync, readdirSync } from 'node:fs'
import { CLIP_MAX } from './ps-scripts.mjs'
import { homedir, hostname as osHostname } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { SLEEP_CHOICES } from '../power.mjs'

const MODE_OF = { 'power-saver': 'saver', balanced: 'balanced', performance: 'gaming' }
const KEY_OF = { saver: 'saver', balanced: 'balanced', gaming: 'turbo' }
const SINK = '@DEFAULT_AUDIO_SINK@'
const POWER_DIR = '/sys/class/power_supply'
const CLIP_SCRIPT = fileURLToPath(new URL('../../linux/save-last-clip.sh', import.meta.url))
const CLIP_SECONDS = 300
const REPLAY_LENGTHS = ['30', '60', '300', '600']
const REPLAY_LEN_SCRIPT = fileURLToPath(new URL('../../linux/replay-length.sh', import.meta.url))

// REPLAY_SECS from ~/.config/vibehub/replay.env (written by linux/replay-length.sh): 300 or 600, else 300.
// The marker written by linux/record-run.sh: "<start epoch> <1 if the replay was on>". Only counts while the recorder really runs.
export function recordState(text, running, now = Date.now()) {
  const m = /^(\d{9,11}) [01]$/m.exec(String(text || ''))
  if (!m || !running) return { on: false, since: 0 }
  return { on: true, since: Math.max(0, Math.floor(now / 1000) - Number(m[1])) }
}
// The video settings of the normal recording (~/.config/vibehub/record.env, written by linux/record-settings.sh). Every value is checked.
export const RECORD_CHOICES = { res: ['screen', '1080', '720'], fps: ['30', '60'], limit: ['1800', '3600', '7200', '14400'], quality: ['medium', 'high', 'very_high'], sound: ['game', 'none'] }
export function recordSettings(text) {
  const get = (k) => new RegExp(`^${k}=(\\S+)$`, 'm').exec(String(text || ''))?.[1]
  const pick = (v, list, d) => (list.includes(v) ? v : d)
  return {
    res: pick(get('REC_RES'), RECORD_CHOICES.res, 'screen'),
    fps: pick(get('REC_FPS'), RECORD_CHOICES.fps, '30'),
    limit: pick(get('REC_LIMIT'), RECORD_CHOICES.limit, '7200'),
    quality: pick(get('REC_Q'), RECORD_CHOICES.quality, 'high'),
    sound: pick(get('REC_SOUND'), RECORD_CHOICES.sound, 'game'),
  }
}
export function replaySecs(text) {
  const m = /^REPLAY_SECS=(\d+)$/m.exec(String(text || ''))
  return m && (m[1] === '300' || m[1] === '600') ? Number(m[1]) : 300
}
const PAD_SCRIPT = fileURLToPath(new URL('../../linux/replay-pad.py', import.meta.url))
const REPLAY_SCRIPT = fileURLToPath(new URL('../../linux/replay-save.sh', import.meta.url))
const RECORD_SETTINGS_SCRIPT = fileURLToPath(new URL('../../linux/record-settings.sh', import.meta.url))
const RECORD_SCRIPT = fileURLToPath(new URL('../../linux/record-run.sh', import.meta.url))
const APP_LABELS = { Steam: 'steam', 'Big Picture (laptop screen)': 'bigpicture' }

export const NAMES = [
  'steam_open', 'steam_bigpicture', 'clip_save', 'replay_save', 'record_start', 'record_stop', 'record_restart', 'record_settings', 'replay_length', 'replay_power', 'replay_pad_test', 'app', 'lock', 'sleep', 'restart', 'shutdown', 'shutdown_cancel', 'screen_off', 'status', 'update', 'restart_remote',
  'timer_set', 'mode_saver', 'mode_balanced', 'mode_gaming', 'volume_set', 'mute_set', 'audio_set', 'limit_set',
  'volume_up', 'volume_down', 'mute', 'media_playpause', 'media_next', 'media_prev',
]

const realSys = {
  read: (f) => {
    try {
      return readFileSync(f, 'utf8').trim()
    } catch {
      return null
    }
  },
  ls: (d) => {
    try {
      return readdirSync(d)
    } catch {
      return []
    }
  },
}

const clean = (v, n) => String(v ?? '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, n)

/** The sinks (sound outputs) from `wpctl status`: [{ id, name, current }]. */
export function parseSinks(text) {
  const out = []
  let inSinks = false
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const head = /^[\s│├└─]*(Devices|Sinks|Sink endpoints|Sources|Source endpoints|Filters|Streams):\s*$/.exec(raw)
    if (head) {
      inSinks = head[1] === 'Sinks'
      continue
    }
    if (/^\S/.test(raw)) inSinks = false // a new top-level part (Audio, Video, Settings)
    if (!inSinks) continue
    const m = /^[\s│├└─]*(\*)?\s*(\d{1,6})\.\s+(.+?)(?:\s+\[vol:[^\]]*\])?\s*$/.exec(raw)
    if (m) out.push({ id: Number(m[2]), name: clean(m[3], 80), current: Boolean(m[1]) })
  }
  return out
}

/** { title, artist, playing, pos, end } from `playerctl metadata` (tab separated: title, artist, status, position in microseconds, length in microseconds). */
export function parseMedia(text) {
  const line = String(text ?? '').trim().split(/\r?\n/)[0] ?? ''
  const [title, artist, status, pos, len] = line.split('\t')
  if (!clean(title, 120)) return null
  const secs = (us) => (Number.isFinite(Number(us)) && Number(us) >= 0 && Number(us) < 86_400e6 ? Math.floor(Number(us) / 1e6) : 0)
  const end = secs(len)
  return { title: clean(title, 120), artist: clean(artist, 120), playing: /^Playing$/i.test(status ?? ''), pos: end ? Math.min(secs(pos), end) : 0, end }
}

/** The Steam user name from Steam's own login file (read only; empty when it is not there). */
export function steamUserFrom(text) {
  const blocks = String(text ?? '').split(/"\d{17}"\s*\{/).slice(1)
  for (const b of blocks) {
    if (/"MostRecent"\s+"1"/.test(b)) {
      const m = /"PersonaName"\s+"([^"]{1,60})"/.exec(b)
      if (m) return clean(m[1], 60)
    }
  }
  return ''
}

// The newest line of `find -printf '%T@ %f'` (seconds since 1970, then the name) as { name, ageSec }.
export function newestClip(out, now = Date.now()) {
  let best = null
  for (const line of String(out || '').split('\n')) {
    const m = /^(\d+)(?:\.\d+)? (.+\.mp4)$/.exec(line.trim())
    if (m && (!best || Number(m[1]) > best.t)) best = { t: Number(m[1]), name: m[2] }
  }
  return best ? { name: best.name.slice(0, 80), ageSec: Math.max(0, Math.round(now / 1000 - best.t)) } : null
}

export function createLinuxActions({ run, power, lpc, launch, hostname = osHostname, sys = realSys, home = homedir(), version = '', platform = process.platform, settleMs = 3000, restart = () => {} }) {
  if (platform !== 'linux') return null
  const boot = Date.now().toString(36)
  const model = () => clean(sys.read('/sys/class/dmi/id/product_name') ?? '', 60)

  async function sinks() {
    const r = await run('wpctl', ['status'])
    return r.ok ? parseSinks(r.out) : []
  }

  async function battery() {
    const bat = (sys.ls ? sys.ls(POWER_DIR) : []).find((n) => /^BAT\d$/.test(n))
    if (!bat) return null
    const cap = Number(sys.read(`${POWER_DIR}/${bat}/capacity`))
    const status = sys.read(`${POWER_DIR}/${bat}/status`) ?? ''
    return Number.isFinite(cap) && cap >= 0 && cap <= 100 ? { percent: cap, onBattery: /^Discharging$/i.test(status) } : null
  }

  const steamUser = () => {
    const text = sys.read(join(home, '.local', 'share', 'Steam', 'config', 'loginusers.vdf')) ?? sys.read(join(home, '.steam', 'steam', 'config', 'loginusers.vdf'))
    return text ? steamUserFrom(text) : ''
  }

  async function info() {
    const safe = (p, empty) => Promise.resolve(p).catch(() => empty)
    const [pw, l, outs, bat, rec, clips] = await Promise.all([safe(power.status(), null), safe(lpc.status(), null), safe(sinks(), []), safe(battery(), null), safe(run('pgrep', ['-x', 'gpu-screen-reco'], 3000), { ok: false }), safe(run('find', [`${home}/Videos/Clips`, '-maxdepth', '1', '-type', 'f', '-name', '*.mp4', '-printf', '%T@ %f\\n'], 3000), { ok: false, out: '' })])
    const sleep = pw?.sleep
    const v = l?.volume
    // How long the instant-replay recorder has been running (seconds): its own process age from ps, asked for one pid that pgrep just found.
    const markerOn = !!sys.read(join(home, '.config', 'vibehub', 'recording'))
    const pid = /^\d+$/m.exec(rec?.out ?? '')?.[0]
    const age = rec?.ok && pid && !markerOn ? await safe(run('ps', ['-o', 'etimes=', '-p', pid], 3000), { ok: false }) : null
    const up = Number(String(age?.out ?? '').trim())
    const replayFor = age?.ok && Number.isFinite(up) && up >= 0 && up < 31_536_000 ? Math.floor(up) : 0
    return {
      name: hostname(),
      model: model(),
      os: 'linux',
      version,
      update: { available: false, boot },
      games: [],
      gameArt: [],
      buttons: [],
      mode: pw?.mode?.available ? (MODE_OF[{ saver: 'power-saver', balanced: 'balanced', turbo: 'performance' }[pw.mode.current]] ?? '') : '',
      favorites: [],
      customGames: [],
      timers: sleep?.available ? { screen: null, sleep: sleep.minutes } : null,
      timerChoices: sleep?.available ? { screen: [], sleep: SLEEP_CHOICES } : null,
      volume: v?.available ? { level: v.percent, muted: v.muted } : null,
      headphones: [],
      btConnected: [],
      btBattery: {},
      handsFree: null,
      gpu: null,
      battery: bat,
      outputs: outs.map((s) => s.name),
      outputNow: outs.find((s) => s.current)?.name ?? '',
      charge: pw?.limit?.available ? { percent: pw.limit.percent, choices: pw.limit.choices, setup: pw.limit.setup } : null,
      apps: Object.keys(APP_LABELS).filter((label) => (l?.apps ?? []).some((a) => a.id === APP_LABELS[label])),
      // Is the instant-replay recorder (linux/replay-service.sh) running right now? A fixed program name, nothing from the phone.
      // A normal recording (linux/record-run.sh) leaves a small marker file while it runs; the replay is only 'on' when the recorder runs and no normal recording does.
      record: { ...recordState(sys.read(join(home, '.config', 'vibehub', 'recording')), !!rec?.ok), settings: recordSettings(sys.read(join(home, '.config', 'vibehub', 'record.env'))) },
      replay: { on: !!rec?.ok && !markerOn, since: replayFor, secs: replaySecs(sys.read(join(home, '.config', 'vibehub', 'replay.env'))), last: newestClip(clips?.ok ? clips.out : '') },
      steam: { user: steamUser(), playing: null, id: '', avatar: false, accounts: [] },
    }
  }

  const fail = (r) => {
    if (r?.error) throw new Error(r.error)
    return r?.message ?? 'Done.'
  }

  // The laptop's clipboard through KDE's Klipper over the user D-Bus (fixed command; the text is ONE argument, never a shell string).
  // It may hold private things, so it is never logged or kept. It needs the KDE desktop: Gaming Mode has no clipboard.
  const KLIPPER = ['--user', '--json=short', 'call', 'org.kde.klipper', '/klipper', 'org.kde.klipper.klipper']
  const noKlipper = () => new Error('The clipboard needs the KDE desktop (Klipper). It does not work in Gaming Mode.')
  async function clipboardGet() {
    const r = await run('busctl', [...KLIPPER, 'getClipboardContents'])
    if (!r.ok) throw noKlipper()
    try {
      return String(JSON.parse(r.out).data?.[0] ?? '').slice(0, CLIP_MAX)
    } catch {
      throw new Error('Could not read the clipboard.')
    }
  }
  async function clipboardSet(text) {
    if (typeof text !== 'string' || !text.length) throw new Error('There is nothing to copy.')
    if (text.length > CLIP_MAX) throw new Error(`That text is too long (limit ${CLIP_MAX} characters).`)
    const r = await run('busctl', [...KLIPPER, 'setClipboardContents', 's', text])
    if (!r.ok) throw noKlipper()
    return `Copied ${text.length} characters to this laptop's clipboard.`
  }

  async function perform(action, arg) {
    switch (action) {
      case 'volume_up':
        return fail(await lpc.volume('up'))
      case 'volume_down':
        return fail(await lpc.volume('down'))
      case 'mute':
        return fail(await lpc.volume('mute'))
      case 'media_playpause':
        return fail(await lpc.media('play-pause'))
      case 'media_next':
        return fail(await lpc.media('next'))
      case 'media_prev':
        return fail(await lpc.media('previous'))
      case 'volume_set': {
        const text = String(arg ?? '')
        const n = Number(text)
        if (!/^\d{1,3}$/.test(text) || n > 100) throw new Error('The volume is a whole number from 0 to 100.')
        const r = await run('wpctl', ['set-volume', SINK, `${n}%`])
        if (!r.ok) throw new Error('Could not change the volume (wpctl did not answer).')
        return `Volume ${n}%.`
      }
      case 'mute_set': {
        if (arg !== 'on' && arg !== 'off') throw new Error('Mute is on or off.')
        const r = await run('wpctl', ['set-mute', SINK, arg === 'on' ? '1' : '0'])
        if (!r.ok) throw new Error('Could not change the sound (wpctl did not answer).')
        return arg === 'on' ? 'Muted.' : 'Sound on.'
      }
      case 'audio_set': {
        const want = String(arg ?? '').toLowerCase().trim()
        const sink = (await sinks()).find((s) => s.name.toLowerCase() === want)
        if (!sink) throw new Error('That audio output is not available on this laptop right now.')
        const r = await run('wpctl', ['set-default', String(sink.id)])
        if (!r.ok) throw new Error('Could not switch the audio output.')
        return `Sound now plays on ${sink.name}.`
      }
      case 'mode_saver':
      case 'mode_balanced':
      case 'mode_gaming':
        return fail(await power.mode(KEY_OF[action.slice(5)]))
      case 'timer_set': {
        const m = /^(screen|sleep):(\d{1,3})$/.exec(String(arg ?? ''))
        if (!m) throw new Error('Pick one of the times in the list.')
        if (m[1] === 'screen') throw new Error('The screen timer is not available on Linux yet. Use System Settings, Power Management.')
        return fail(await power.sleep(Number(m[2])))
      }
      case 'limit_set': {
        if (!/^\d{2,3}$/.test(String(arg ?? ''))) throw new Error('Pick one of the charge limits in the list.')
        return fail(await power.limit(Number(arg)))
      }
      case 'sleep':
        return fail(await lpc.power('sleep'))
      case 'restart':
        return fail(await lpc.power('restart'))
      case 'shutdown':
        return fail(await lpc.power('shutdown'))
      case 'shutdown_cancel':
        return 'Nothing is waiting to be cancelled: on this laptop restart and turn off happen at once.'
      case 'lock': {
        const r = await run('loginctl', ['lock-session'])
        if (!r.ok) throw new Error('Could not lock the screen from here.')
        return 'Locked.'
      }
      case 'screen_off':
        throw new Error('Screen off is not available on Linux yet.')
      case 'steam_open':
        return fail(await lpc.app('steam'))
      case 'steam_bigpicture': {
        const r = await launch('steam', ['steam://open/bigpicture'])
        if (!r.ok) throw new Error('Could not start Steam. Is someone signed in to the desktop?')
        return 'Opening Big Picture.'
      }
      case 'clip_save': {
        // A FIXED script and a FIXED length: nothing from the phone reaches the command.
        const r = await run('bash', [CLIP_SCRIPT, String(CLIP_SECONDS)], 180_000)
        if (!r.ok) throw new Error((r.err || r.out || 'Could not save the clip.').split('\n').pop().slice(0, 200))
        return (r.out || 'Saved.').split('\n').pop().slice(0, 200)
      }
      case 'replay_save': {
        // A FIXED script; the length must be one of the fixed values, nothing else from the phone reaches the command.
        const secs = String(arg ?? '600')
        if (!REPLAY_LENGTHS.includes(secs)) throw new Error('Choose 30 seconds, 60 seconds, 5 minutes or 10 minutes.')
        const r = await run('bash', [REPLAY_SCRIPT, secs], 30_000)
        if (!r.ok) throw new Error((r.err || r.out || 'Could not save the replay.').split('\n').pop().slice(0, 200))
        return (r.out || 'Saved.').split('\n').pop().slice(0, 200)
      }
      case 'record_start':
      case 'record_stop':
      case 'record_restart': {
        // A FIXED script and one of two fixed words: nothing from the phone reaches the command.
        const r = await run('bash', [RECORD_SCRIPT, { record_start: 'start', record_stop: 'stop', record_restart: 'restart' }[action]], 60_000)
        if (!r.ok) throw new Error((r.err || r.out || 'Could not change the recording.').split('\n').pop().slice(0, 200))
        return (r.out || 'Done.').split('\n').pop().slice(0, 200)
      }
      case 'record_settings': {
        // Five words from fixed lists ("1080,30,7200,high,game"); each is checked here and again in the script. Nothing else reaches the command.
        const [res, fps, limit, quality, sound] = String(arg ?? '').split(',')
        const C = RECORD_CHOICES
        if (!C.res.includes(res) || !C.fps.includes(fps) || !C.limit.includes(limit) || !C.quality.includes(quality) || !C.sound.includes(sound)) throw new Error('One of the video settings is not allowed.')
        const r = await run('bash', [RECORD_SETTINGS_SCRIPT, res, fps, limit, quality, sound], 10_000)
        if (!r.ok) throw new Error((r.err || r.out || 'Could not save the video settings.').split('\n').pop().slice(0, 200))
        return (r.out || 'Saved.').split('\n').pop().slice(0, 200)
      }
      case 'replay_pad_test': {
        // A 20-second check of the controller shortcut: lists the devices it listens to and every button pressed meanwhile.
        // Fixed script and fixed options; nothing from the phone is used. The answer is shown on the Record tab.
        const r = await run('python3', [PAD_SCRIPT, '--test', '--seconds', '20'], 30_000)
        const text = String(r.out || r.err || '').trim()
        if (!text) throw new Error('The check printed nothing. Is python3 installed?')
        return text.slice(-1800)
      }
      case 'replay_power': {
        // Start or stop the instant-replay service: FIXED unit name, only 'on' or 'off' from the phone.
        const on = String(arg ?? '') === 'on'
        if (!on && String(arg ?? '') !== 'off') throw new Error('Choose on or off.')
        const r = await run('systemctl', ['--user', on ? 'start' : 'stop', 'vibehub-replay.service'], 20_000)
        if (!r.ok) throw new Error('Could not ' + (on ? 'start' : 'stop') + ' the recorder. Is it installed? Run linux/replay-service.sh once.')
        if (!on) return 'Recorder off.'
        // Starting the service is not enough: in Gaming Mode the recorder can quit a moment later. Look again before saying it is on.
        await new Promise((res) => setTimeout(res, settleMs))
        const up = await run('pgrep', ['-x', 'gpu-screen-reco'], 3000)
        if (!up.ok) throw new Error('The recorder started but stopped right away (it cannot reach the screen). Run: bash linux/replay-service.sh --doctor')
        return 'Recorder on. It needs a minute to fill.'
      }
      case 'replay_length': {
        // A FIXED script; only 5 or 10 minutes can be asked for.
        const secs = String(arg ?? '')
        if (secs !== '300' && secs !== '600') throw new Error('Choose 5 minutes or 10 minutes.')
        const r = await run('bash', [REPLAY_LEN_SCRIPT, secs], 20_000)
        if (!r.ok) throw new Error((r.err || r.out || 'Could not change the replay length.').split('\n').pop().slice(0, 200))
        return (r.out || 'Done.').split('\n').pop().slice(0, 200)
      }
      case 'app': {
        const id = APP_LABELS[String(arg ?? '')]
        if (!id) throw new Error('That app is not in the list.')
        return fail(await lpc.app(id))
      }
      case 'status': {
        const [i] = await Promise.all([info()])
        return [`${i.name}${i.model ? ` (${i.model})` : ''}`, i.battery ? `Battery ${i.battery.percent}%${i.battery.onBattery ? ', on battery' : ', plugged in'}` : '', i.volume ? `Volume ${i.volume.muted ? 'muted' : `${i.volume.level}%`}` : '', i.mode ? `Power mode: ${i.mode}` : ''].filter(Boolean).join('. ') + '.'
      }
      case 'update':
        return 'Vibe Hub updates on Bazzite with the update button at the top of the page.'
      case 'restart_remote':
        restart()
        return 'Restarting Vibe Hub: reload this page in about 15 seconds.'
      default:
        throw new Error('That is not available on Linux yet.')
    }
  }

  async function media() {
    const r = await run('playerctl', ['metadata', '--format', '{{title}}\t{{artist}}\t{{status}}\t{{position}}\t{{mpris:length}}'])
    return r.ok ? parseMedia(r.out) : null
  }

  return {
    names: NAMES,
    info,
    run: perform,
    header: async () => ({ name: hostname(), battery: await battery().catch(() => null), mode: (await info().catch(() => ({}))).mode ?? '' }),
    media,
    clipboardGet,
    clipboardSet,
    cover: async () => null,
    avatar: async () => null,
    gameArt: async () => null,
    problems: () => [],
    gameSources: async () => null,
    handsFreeInfo: async () => null,
    btAudioReport: async () => [],
    timings: async () => [],
  }
}
