import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import { homedir } from 'node:os'
import { join } from 'node:path'

export const PIN_RE = /^\d{6,12}$/
const PARAMS = { N: 16384, r: 8, p: 1 }

/** Where the admin helper keeps the PIN: a folder only administrators can read (install.ps1 sets that up). */
export const adminDir = (env = process.env) => join(env.ProgramData || 'C:\\ProgramData', 'VibeHubAdmin')
export const pinFile = (env = process.env) => join(adminDir(env), 'pin.json')
export const adminLog = (home = homedir()) => join(home, '.vibehub', 'admin.log')

export function hashPin(pin) {
  const salt = randomBytes(16)
  return { v: 1, salt: salt.toString('base64'), hash: scryptSync(pin, salt, 32, PARAMS).toString('base64') }
}

export function verifyPin(pin, rec) {
  if (!rec || typeof pin !== 'string' || pin.length > 64 || typeof rec.salt !== 'string' || typeof rec.hash !== 'string') return false
  try {
    const got = scryptSync(pin, Buffer.from(rec.salt, 'base64'), 32, PARAMS)
    const want = Buffer.from(rec.hash, 'base64')
    return want.length === got.length && timingSafeEqual(got, want)
  } catch {
    return false
  }
}
