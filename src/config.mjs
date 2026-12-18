import { homedir, hostname } from 'node:os'
import { join } from 'node:path'
import { readJson, writeAtomic } from './fsutil.mjs'

const NETWORKS = ['loopback', 'tailscale', 'lan']

export const defaults = () => ({
  port: 8800,
  root: join(homedir(), 'Documents', 'GitHub'), // every Git project directly inside this folder is listed
  hide: [], // folder names to leave out of the list
  allow: ['loopback', 'tailscale'], // add 'lan' to also allow your home Wi-Fi
  console: true, // the Console tab (normal-rights commands). false = switched off
  adminPort: 8809, // where the elevated admin helper listens (this PC only)
  pc: true, // the PC controls (Remote PC) built into the hub; false switches them off
  name: '', // this laptop's name on the Home tab and the shortcut icon; empty = the computer's own name
  theme: 'auto', // colour theme of this laptop (see themes.mjs); auto = picked from the name
  prDir: '', // the folder that holds the PR plan page (its index.html); empty = vault-01/pr-notes next to this hub
  diaryDir: '', // the folder that holds the diary app (its index.html); empty = vault-01/diary-app next to this hub
  vaultDir: '', // the private vault folder (it holds projects.md for the projects board); empty = vault-01 next to this hub
  boardOwner: '', // your GitHub user name, only to add "Open on GitHub" links to the projects board (letters, digits, hyphens)
  autoLaptop: false, // Bazzite: when the desktop opens (started by the login screen), switch by itself to the one-tap desktop on the laptop screen (Settings card)
  servicePorts: {}, // only if a program uses another port, e.g. { "remotetv": 8793 }
})

/** A laptop name: letters, digits, spaces and . _ - only, at most 16 characters. */
export const cleanName = (s) => String(s).replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 16)
export const laptopName = (config) => config.name || cleanName(hostname()) || 'Laptop'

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
    console: c.console !== false,
    adminPort: Number.isInteger(Number(c.adminPort)) && Number(c.adminPort) >= 1024 && Number(c.adminPort) <= 65535 ? Number(c.adminPort) : d.adminPort,
    pc: c.pc !== false,
    name: typeof c.name === 'string' ? cleanName(c.name) : '',
    theme: typeof c.theme === 'string' && /^[a-z]{3,12}$/.test(c.theme) ? c.theme : 'auto',
    prDir: typeof c.prDir === 'string' ? c.prDir.slice(0, 500) : d.prDir,
    diaryDir: typeof c.diaryDir === 'string' ? c.diaryDir.slice(0, 500) : d.diaryDir,
    vaultDir: typeof c.vaultDir === 'string' ? c.vaultDir.slice(0, 500) : d.vaultDir,
    boardOwner: typeof c.boardOwner === 'string' && /^[A-Za-z0-9-]{1,39}$/.test(c.boardOwner.trim()) ? c.boardOwner.trim() : d.boardOwner,
    autoLaptop: c.autoLaptop === true,
    servicePorts: Object.fromEntries(Object.entries(c.servicePorts && typeof c.servicePorts === 'object' ? c.servicePorts : {}).filter(([, v]) => Number.isInteger(v) && v >= 1 && v <= 65535)),
  }
}

export const loadConfig = (file) => normalizeConfig(readJson(file, {}))
export const saveConfig = (file, config) => writeAtomic(file, `${JSON.stringify(normalizeConfig(config), null, 2)}\n`)
