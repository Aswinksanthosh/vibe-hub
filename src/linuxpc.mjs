/**
 * Bazzite (Linux): the basic "PC controls" from the phone: power buttons, volume and media keys, and a few apps (Steam, Big Picture).
 * (On Windows the Remote PC tab does these, src/pc/actions.mjs.)
 *
 * The phone sends only a WORD from a fixed list (an action name or an app id); the hub maps it to one fixed command. No text from the phone
 * is ever part of a command or a path.
 *   - power:  `systemctl --no-ask-password suspend|reboot|poweroff`  (a refusal is reported; if it is accepted, the page gets its reply while the laptop goes down)
 *   - volume: `wpctl set-volume / set-mute @DEFAULT_AUDIO_SINK@`  (PipeWire; the volume never goes above 100 percent)
 *   - media:  `playerctl play-pause|next|previous`
 *   - apps:   `steam`, `steam -shutdown`, and the owner's own shortcut `bigpicture-laptop` (only if its .desktop file exists)
 * The permission to power off, restart or sleep from a background program comes from ONE polkit rule written by linux/allow-power-control.sh.
 * Untested on a real Bazzite (only with pretend commands).
 */
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

export const POWER = { sleep: ['suspend', 'Going to sleep.'], restart: ['reboot', 'Restarting the laptop.'], shutdown: ['poweroff', 'Shutting the laptop down.'] }
export const VOLUME = ['up', 'down', 'mute']
export const MEDIA = { 'play-pause': 'play-pause', next: 'next', previous: 'previous' }
const SETUP = 'The hub is not allowed to do this yet. Run once in the Bazzite terminal, in the vibe-hub folder:  bash linux/allow-power-control.sh'
const denied = (text) => /authenticat|polkit|not authorized|access denied|permission/i.test(text)
const SINK = '@DEFAULT_AUDIO_SINK@'
const BIG_PICTURE = 'bigpicture-laptop'

/** Starts a program and does not wait for it (Steam keeps running). */
export const realLaunch = (file, args) =>
  new Promise((resolve) => {
    try {
      const child = spawn(file, args, { detached: true, stdio: 'ignore' })
      child.on('error', () => resolve({ ok: false }))
      child.on('spawn', () => {
        child.unref()
        resolve({ ok: true })
      })
    } catch {
      resolve({ ok: false })
    }
  })

const realExists = (file) => existsSync(file)

export function createLinuxPc({ run, launch = realLaunch, later = (fn, ms) => setTimeout(fn, ms), exists = realExists, home = homedir(), platform = process.platform }) {
  const linux = platform === 'linux'
  const bigPictureFile = join(home, '.local', 'share', 'applications', `${BIG_PICTURE}.desktop`)

  async function readVolume() {
    const r = await run('wpctl', ['get-volume', SINK])
    const m = /Volume:\s*([\d.]+)/.exec(String(r.out))
    if (!r.ok || !m) return { available: false }
    return { available: true, percent: Math.round(Number(m[1]) * 100), muted: /\[MUTED\]/.test(r.out) }
  }

  const apps = () => [
    { id: 'steam', name: 'Open Steam' },
    ...(exists(bigPictureFile) ? [{ id: 'bigpicture', name: 'Big Picture (laptop screen)' }] : []),
    { id: 'steam-close', name: 'Close Steam' },
  ]

  async function status() {
    if (!linux) return { supported: false, reason: 'Only on Linux (Bazzite). On Windows these are in the Remote PC tab.' }
    const media = await run('playerctl', ['--version'])
    return { supported: true, power: Object.keys(POWER), volume: await readVolume(), media: { available: media.ok }, apps: apps() }
  }

  async function power(action) {
    if (!linux) return { error: 'Only on Linux (Bazzite).' }
    if (typeof action !== 'string' || !Object.hasOwn(POWER, action)) return { error: 'Pick sleep, restart or shut down.' }
    const [verb, message] = POWER[action]
    // A refusal (no polkit rule) comes back within a moment; a command that is accepted returns at once or keeps going while the laptop shuts down.
    const r = await Promise.race([run('systemctl', ['--no-ask-password', verb], 20_000), new Promise((res) => later(() => res(null), 1500))])
    if (r && !r.ok) return { error: denied(`${r.err}\n${r.out}`) ? SETUP : `Could not do that. ${String(r.err || r.out).trim().split('\n').slice(-1)[0] || ''}` }
    return { message }
  }

  async function volume(action) {
    if (!linux) return { error: 'Only on Linux (Bazzite).' }
    if (typeof action !== 'string' || !VOLUME.includes(action)) return { error: 'Pick up, down or mute.' }
    const args = action === 'up' ? ['set-volume', '-l', '1.0', SINK, '5%+'] : action === 'down' ? ['set-volume', SINK, '5%-'] : ['set-mute', SINK, 'toggle']
    const r = await run('wpctl', args)
    if (!r.ok) return { error: 'Could not change the volume (wpctl, the PipeWire tool, did not answer).' }
    const v = await readVolume()
    return { volume: v, message: !v.available ? 'Done.' : v.muted ? 'Muted.' : `Volume ${v.percent} percent.` }
  }

  async function media(action) {
    if (!linux) return { error: 'Only on Linux (Bazzite).' }
    if (typeof action !== 'string' || !Object.hasOwn(MEDIA, action)) return { error: 'Pick play/pause, next or previous.' }
    const r = await run('playerctl', [MEDIA[action]])
    if (!r.ok) return { error: /not found|ENOENT/i.test(`${r.err}${r.out}`) || !r.err ? 'playerctl is not installed on this Linux, or no player is open.' : 'No media player is open.' }
    return { message: { 'play-pause': 'Play / pause sent.', next: 'Next track.', previous: 'Previous track.' }[action] }
  }

  async function app(id) {
    if (!linux) return { error: 'Only on Linux (Bazzite).' }
    if (typeof id !== 'string' || !apps().some((a) => a.id === id)) return { error: 'That app is not in the list.' }
    if (id === 'steam-close') {
      const r = await run('steam', ['-shutdown'], 20_000)
      return r.ok ? { message: 'Closing Steam.' } : { error: 'Could not close Steam.' }
    }
    const r = id === 'steam' ? await launch('steam', []) : await launch('gtk-launch', [BIG_PICTURE])
    return r.ok ? { message: id === 'steam' ? 'Opening Steam.' : 'Opening Big Picture on the laptop screen.' } : { error: 'Could not start it. Is someone signed in to the desktop?' }
  }

  return { status, power, volume, media, app }
}
