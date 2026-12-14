/**
 * "This laptop" key: lets the hub be opened in the laptop's OWN browser without scanning a QR code.
 * Every run forgets the old "This laptop" entries and adds a fresh one, so there is never more than one. The key is shown only in the
 * address that is opened (the phone list keeps just its fingerprint), and it is a normal paired-phone key: it can be forgotten in Settings.
 * The address is always the laptop itself (127.0.0.1) and the hub's own port; nothing is read from outside.
 */

export const LOCAL_LABEL = 'This laptop'

export function localLink(auth, port) {
  const p = Number(port)
  if (!Number.isInteger(p) || p < 1 || p > 65535) throw new Error('Bad port.')
  for (const phone of auth.list()) if (phone.label === LOCAL_LABEL) auth.forget(phone.id)
  const { key } = auth.add(LOCAL_LABEL)
  return `http://127.0.0.1:${p}/?k=${key}`
}
