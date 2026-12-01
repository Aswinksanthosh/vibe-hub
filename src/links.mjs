/**
 * One shortcut per laptop: the hub's Home tab opens the other programs (Remote PC, Remote TV, Vibe Edit) from buttons.
 * Each program has its own pairing key. The owner pastes a program's address once; only its KEY is stored (on this laptop,
 * in the hub's own folder, never in GitHub). Links are rebuilt from the address the phone is using now plus the program's
 * fixed port, so nothing a phone sends can point somewhere else.
 */
import { readJson, writeAtomic } from './fsutil.mjs'

const KEY = /^[A-Za-z0-9_-]{20,64}$/

/** The pairing key inside a pasted address (or the bare key), when the address is for this program's port. */
export function keyFromPaste(raw, port) {
  const text = String(raw ?? '').trim()
  if (KEY.test(text)) return text
  let u
  try {
    u = new URL(text)
  } catch {
    return null
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null
  if (Number(u.port || (u.protocol === 'https:' ? 443 : 80)) !== Number(port)) return null
  const k = u.searchParams.get('k') ?? ''
  return KEY.test(k) ? k : null
}

export function createLinks({ file }) {
  const load = () => {
    const d = readJson(file, {})
    return d && typeof d === 'object' ? d : {}
  }
  return {
    get: (id) => (KEY.test(load()[id] ?? '') ? load()[id] : ''),
    set(id, key) {
      writeAtomic(file, `${JSON.stringify({ ...load(), [id]: key }, null, 2)}\n`)
    },
    clear(id) {
      const d = load()
      delete d[id]
      writeAtomic(file, `${JSON.stringify(d, null, 2)}\n`)
    },
  }
}
