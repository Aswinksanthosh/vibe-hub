import { homedir } from 'node:os'
import { join } from 'node:path'
import { readJson, writeAtomic } from './fsutil.mjs'

const NETWORKS = ['loopback', 'tailscale', 'lan']

export const defaults = () => ({
  port: 8800,
  root: join(homedir(), 'Documents', 'GitHub'), // every Git project directly inside this folder is listed
  hide: [], // folder names to leave out of the list
  allow: ['loopback', 'tailscale'], // add 'lan' to also allow your home Wi-Fi
  vibeEdit: '', // the vibe-edit folder; empty = a folder named vibe-edit inside `root`
  servicePorts: {}, // only if a program uses another port, e.g. { "remotepc": 8791 }
  videoHosts: [], // sites a phone may send links from; empty = the built-in list (Instagram, YouTube, TikTok ...)
})

/** Settings with safe values: anything missing or odd falls back to the default. */
export function normalizeConfig(raw) {
  const d = defaults()
  const c = raw && typeof raw === 'object' ? raw : {}
  const port = Number(c.port)
  const allow = Array.isArray(c.allow) ? c.allow.filter((n) => NETWORKS.includes(n)) : d.allow
  return {
    port: Number.isInteger(port) && port >= 1024 && port <= 65535 ? port : d.port,
    root: typeof c.root === 'string' && c.root.trim() ? c.root.trim() : d.root,
    hide: Array.isArray(c.hide) ? c.hide.filter((h) => typeof h === 'string') : d.hide,
    allow: allow.length ? allow : d.allow,
    vibeEdit: typeof c.vibeEdit === 'string' ? c.vibeEdit.trim() : '',
    servicePorts: Object.fromEntries(Object.entries(c.servicePorts && typeof c.servicePorts === 'object' ? c.servicePorts : {}).filter(([, v]) => Number.isInteger(v) && v >= 1 && v <= 65535)),
    videoHosts: Array.isArray(c.videoHosts) ? c.videoHosts.filter((h) => typeof h === 'string' && /^[a-z0-9.-]+$/i.test(h)) : [],
  }
}

export const loadConfig = (file) => normalizeConfig(readJson(file, {}))
export const saveConfig = (file, config) => writeAtomic(file, `${JSON.stringify(normalizeConfig(config), null, 2)}\n`)
