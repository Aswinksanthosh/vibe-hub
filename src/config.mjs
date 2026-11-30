import { homedir } from 'node:os'
import { join } from 'node:path'
import { readJson, writeAtomic } from './fsutil.mjs'

const NETWORKS = ['loopback', 'tailscale', 'lan']

export const defaults = () => ({
  port: 8800,
  root: join(homedir(), 'Documents', 'GitHub'), // every Git project directly inside this folder is listed
  hide: [], // folder names to leave out of the list
  allow: ['loopback', 'tailscale'], // add 'lan' to also allow your home Wi-Fi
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
  }
}

export const loadConfig = (file) => normalizeConfig(readJson(file, {}))
export const saveConfig = (file, config) => writeAtomic(file, `${JSON.stringify(normalizeConfig(config), null, 2)}\n`)
