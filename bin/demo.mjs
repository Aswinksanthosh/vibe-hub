#!/usr/bin/env node
// A pretend laptop, to look at the whole hub on any computer (nothing real is done):   node bin/demo.mjs [port] [theme] [name]
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createAuth } from '../src/auth.mjs'
import { normalizeConfig } from '../src/config.mjs'
import { createLinks } from '../src/links.mjs'
import { createTrylist } from '../src/trylist.mjs'
import { createPin } from '../src/pc/pin.mjs'
import { createPcApi } from '../src/pc/server.mjs'
import { createSettings } from '../src/pc/settings.mjs'
import { createHub } from '../src/server.mjs'

const port = Number(process.argv[2]) || 8801
const dir = mkdtempSync(join(tmpdir(), 'hub-demo-'))
const root = join(dir, 'GitHub')
mkdirSync(root)
const auth = createAuth({ file: join(dir, 'phones.json') })
const { key } = auth.add('Demo phone')
const info = {
  name: process.argv[4] || 'ROG', model: 'ROG Strix G16', games: ['Counter-Strike 2', 'Hades', 'Portal 2'], gameArt: [], buttons: ['my tests'],
  headphones: ['OnePlus Buds Pro', 'AirPods Pro'], btConnected: ['OnePlus Buds Pro'], outputs: ['Speakers (Realtek Audio)', 'OnePlus Buds Pro Stereo', 'Monitor (HDMI)'],
  apps: ['Discord', 'Spotify', 'Chrome', 'OBS Studio'], volume: { level: 42, muted: false }, mode: 'balanced',
  steam: { user: 'DemoPlayer', playing: '', id: '1', avatar: false, accounts: [{ id: '1', name: 'DemoPlayer' }, { id: '2', name: 'Second Account' }] },
}
const actions = { info: async () => info, run: async (a, arg) => {
    if (/^mode_(saver|balanced|gaming)$/.test(a)) info.mode = a.slice(5)
    return `Demo: ${a}${arg ? ` (${arg})` : ''}. Nothing was really done.`
  },
  header: async () => ({ name: info.name, battery: { percent: 82, onBattery: false }, mode: info.mode }), avatar: async () => null, gameArt: async () => null }
const pin = createPin({ file: join(dir, 'pin.json') })
const pcConfig = { allow: ['loopback'] }
const settings = createSettings({ file: join(dir, 'pc-config.json'), appsFile: join(dir, 'apps.json'), config: pcConfig, pin, run: async () => ({ ok: true, out: '' }), platform: 'linux', version: 'demo' })
const pc = { api: createPcApi({ auth, pin, settings, actions, config: pcConfig, version: 'demo' }) }
const services = {
  state: async () => ({ supported: true, services: [{ id: 'remotetv', name: 'Remote TV', installed: true, running: false }, { id: 'vibeedit', name: 'Vibe Edit', installed: !process.env.DEMO_NO_EDIT, running: !process.env.DEMO_NO_EDIT }, { id: 'hub', name: 'Vibe Hub', installed: true, running: true }], startup: { remotetv: false, vibeedit: true } }),
  info: (id) => ({ remotetv: { id, name: 'Remote TV', port: 8793 }, vibeedit: { id, name: 'Vibe Edit', port: 8802 } })[id] ?? null,
  setStartup: async (id, on) => ({ ok: true, enabled: on, message: `Demo: ${id} ${on ? 'will' : 'will not'} start with the laptop.` }),
  restartMany: async (ids) => ({ results: ids.map((id) => ({ id, ok: true, message: 'Demo.' })), selfRestart: false }),
}
// a pretend private list, so the Project Manager tab has something to show (nothing real)
const vault = join(dir, 'vault-01')
mkdirSync(vault)
writeFileSync(join(vault, 'repos.md'), `# Repositories to try

## To try

- [ ] **video-captions-ai**
  https://github.com/example/video-captions-ai
  Makes subtitles from speech on your own computer. Seen in a YouTube video about editing.
- [ ] **tiny-notes**
  https://github.com/example/tiny-notes
  A very small notes app. Good to learn from.
`)
writeFileSync(join(vault, 'todo.md'), `# Todo

## To do

- [ ] **Try video-captions-ai on one clip** — added 2026-12-20
  Repo: video-captions-ai
- [ ] **Add the new phone to the Hub** — added 2026-12-19
- [x] **Fold the Power mode card** — added 2026-12-18
`)
writeFileSync(join(vault, 'projects.md'), `# projects (pretend)

| Project | Repo | Type | Visibility | Status | Licence today | Move to Shield? | Backup |
|---|---|---|---|---|---|---|---|
| Demo Site | demo-site | static site | public | live, used every week | MIT | yes | GitHub |
| Phone Remote | phone-remote | node tool | public | working | check | yes | GitHub |
| Dream App | dream-app | python tool | private | [idea] only a sketch | none | optional | none yet |

## Open items
- Try the playbook with a tiny trial project.
`)
const config = normalizeConfig({ root, allow: ['loopback'], name: process.argv[4] || 'ROG', theme: process.argv[3] || 'auto', vaultDir: vault })
const server = createHub({ config, auth, pc, services, links: createLinks({ file: join(dir, 'links.json') }), trylist: createTrylist({ file: join(dir, 'try-marks.json') }), saveSettings: (p) => Object.assign(config, p), editAuth: createAuth({ file: join(dir, 'edit.json') }), pairing: () => ({ url: 'http://100.0.0.1/?k=demo', svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#000"/></svg>' }) })
server.listen(port, '127.0.0.1', () => console.log(`Demo running. Open: http://127.0.0.1:${port}/?k=${key}`))
