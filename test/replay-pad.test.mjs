import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const pad = join(here, '..', 'linux', 'replay-pad.py')
const havePython = process.platform !== 'win32' && spawnSync('python3', ['--version']).status === 0

function py(code) {
  const r = spawnSync('python3', ['-B', '-I', '-c', `import importlib.util\ns=importlib.util.spec_from_file_location('pad', ${JSON.stringify(pad)})\nm=importlib.util.module_from_spec(s)\ns.loader.exec_module(m)\n${code}`], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  return r.stdout.trim()
}

test('replay-pad: Select + R3 held 1 s saves 60, Select + L3 saves 300, only once per hold', { skip: !havePython }, () => {
  const out = py(`
c = m.Chord()
c.event(m.BTN_SELECT, 1, 0.0); c.event(m.BTN_THUMBR, 1, 0.2)
print(c.tick(0.9), c.tick(1.3), c.tick(3.0))
c.event(m.BTN_THUMBR, 0, 3.1); c.event(m.BTN_SELECT, 0, 3.1)
c.event(m.BTN_SELECT, 1, 20.0); c.event(m.BTN_THUMBL, 1, 20.1)
print(c.tick(21.2))
`)
  assert.equal(out, 'None 60 None\n300')
})

test('replay-pad: one button alone, a short press or a second hold inside the cooldown does nothing', { skip: !havePython }, () => {
  const out = py(`
c = m.Chord()
c.event(m.BTN_THUMBR, 1, 0.0); print(c.tick(5.0))
c.event(m.BTN_SELECT, 1, 6.0); c.event(m.BTN_SELECT, 0, 6.3); print(c.tick(9.0))
c.event(m.BTN_SELECT, 1, 10.0); print(c.tick(12.0))
c.event(m.BTN_THUMBR, 0, 12.1); c.event(m.BTN_SELECT, 0, 12.1)
c.event(m.BTN_SELECT, 1, 13.0); c.event(m.BTN_THUMBR, 1, 13.0); print(c.tick(14.5))
`)
  assert.equal(out, 'None\nNone\n60\nNone')
})

test('replay-pad: finds joysticks and the Steam virtual keyboard (not the real keyboard or the power buttons), and only asks for fixed lengths', { skip: !havePython }, () => {
  const d = mkdtempSync(join(tmpdir(), 'pad-'))
  const f = join(d, 'devices')
  writeFileSync(f, 'N: Name="AT keyboard"\nH: Handlers=sysrq kbd event3 leds\n\nN: Name="Sleep Button"\nH: Handlers=kbd event1\n\nN: Name="Pad"\nH: Handlers=event7 js0\n\nN: Name="Virtual"\nH: Handlers=js1 event9\n\nN: Name="Valve Software Steam Controller"\nH: Handlers=sysrq kbd mouse3 event22\n')
  assert.equal(py(`print(' '.join(m.gamepads(${JSON.stringify(f)})))`), '/dev/input/event7 /dev/input/event9 /dev/input/event22')
  assert.equal(py('print(sorted(set(m.ACTIONS.values()) | set(m.KEYS.values())))'), "['30', '300', '60', '600']")
})

test('replay-pad: L4 F7 = 30 s, L5 F5 = 60 s, R4 F8 = 5 min, R5 F6 = 10 min, other keys nothing, quick repeats ignored', { skip: !havePython }, () => {
  const out = py(`
c = m.Chord()
print(c.key(65, 10.0), c.key(65, 11.0), c.key(63, 14.0), c.key(66, 20.0), c.key(64, 30.0), c.key(30, 40.0))
`)
  assert.equal(out, '30 None 60 300 600 None')
})
