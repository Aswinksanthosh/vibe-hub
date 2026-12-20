import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, describe, test } from 'node:test'
import { createAuth } from '../src/auth.mjs'
import { BOOT_TASK, BOOT_TASKS, DEFAULT_COMMAND, DEFAULT_LINUX_COMMAND, OFF_COMMAND, ON_COMMAND, STATUS_COMMAND, bootRemoveScript, bootSetupScript, bootSetupSteps, createBootMenu, parseBootState, parseConfState } from '../src/bootmenu.mjs'
import { LOCAL_LABEL, localLink } from '../src/local.mjs'
import { normalizeConfig } from '../src/config.mjs'
import { createHub } from '../src/server.mjs'

/** A pretend laptop: the three tasks answer by writing the answer file, like the real locked tasks do. */
function fakeLaptop({ secureBoot = 'off', entries = 2, on = false, tasks = Object.values(BOOT_TASK), silent = false, confOk = true } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'boot-'))
  const stateFile = join(dir, 'boot.json')
  const confFile = join(dir, 'conf.json')
  const L = { secureBoot, entries, on, at: 100, calls: [], stateFile, confFile, confRuns: 0 }
  const write = () => {
    L.at += 1
    writeFileSync(stateFile, JSON.stringify({ secureBoot: L.secureBoot, entries: L.entries, on: L.on, at: L.at }))
  }
  L.run = async (file, args) => {
    L.calls.push([file, ...args].join(' '))
    if (file !== 'schtasks.exe') return { ok: false, out: '', err: `unexpected ${file}` }
    if (args[0] === '/query') return { ok: tasks.includes(args[2]), out: '', err: '' }
    if (args[0] === '/run') {
      if (!tasks.includes(args[2])) return { ok: false, out: '', err: 'not found' }
      if (silent) return { ok: true, out: '', err: '' }
      if (args[2] === BOOT_TASK.conf || args[2] === BOOT_TASK.confLinux) {
        L.confRuns++
        L.at += 1
        writeFileSync(confFile, JSON.stringify({ ok: confOk, message: confOk ? 'Windows is the default; the rEFInd menu waits 5 seconds.' : 'The rEFInd settings file was not found on the EFI partition.', at: L.at }))
        return { ok: true, out: '', err: '' }
      }
      if (args[2] === BOOT_TASK.on && L.secureBoot === 'off' && L.entries > 0) L.on = true // the task itself refuses with Secure Boot on
      if (args[2] === BOOT_TASK.off) L.on = false
      write()
      return { ok: true, out: '', err: '' }
    }
    return { ok: false, out: '', err: 'unexpected' }
  }
  return L
}

const make = (opts) => {
  const L = fakeLaptop(opts)
  return { L, boot: createBootMenu({ run: L.run, platform: 'win32', stateFile: L.stateFile, confFile: L.confFile, sleep: async () => {} }) }
}

describe('the answer file', () => {
  test('is read carefully', () => {
    assert.deepEqual(parseBootState('{"secureBoot":"off","entries":2,"on":true,"at":5}'), { secureBoot: 'off', entries: 2, on: true, at: 5 })
    assert.deepEqual(parseBootState('﻿{"secureBoot":"on","entries":0,"on":false,"at":1}'), { secureBoot: 'on', entries: 0, on: false, at: 1 })
    assert.equal(parseBootState('{"secureBoot":"maybe","entries":-4,"on":"yes","at":"x"}').secureBoot, 'unknown')
    assert.deepEqual(parseBootState('{"secureBoot":"off","entries":-4,"on":"yes","at":"x"}'), { secureBoot: 'off', entries: 0, on: false, at: 0 })
    for (const bad of ['', 'nope', undefined, null]) assert.equal(parseBootState(bad), null)
  })
})

describe('the fixed commands', () => {
  test('only the rEFInd entries are touched, Secure Boot gates "on", and "off" never deletes anything', () => {
    assert.match(ON_COMMAND, /\(Get-SecureBoot\) -eq 'off'/, 'the locked task refuses with Secure Boot on by itself')
    assert.match(ON_COMMAND, /displayorder \$e\.Id \/addfirst/)
    assert.match(OFF_COMMAND, /displayorder \$e\.Id \/remove/)
    for (const c of [ON_COMMAND, OFF_COMMAND, STATUS_COMMAND]) {
      assert.ok(!/\/delete|\/deletevalue|bcdedit \/set '\{bootmgr\}'|\/default/i.test(c), 'no deleting, no change to the Windows entry')
      assert.match(c, /refind_x64\\\.efi/, 'entries are found by the rEFInd file name, never by a stored ID')
    }
    assert.ok(!/bcdedit \/set/.test(STATUS_COMMAND), 'the status task only reads')
    assert.ok(!/\$env:|\{\{|\$args|\$input/.test(ON_COMMAND.replace(/\$env:ProgramData/g, '')), 'nothing from outside gets into the command')
  })
  test('setup makes three tasks that never run by themselves, an answer folder users can only read, and the tasks decode back to the commands', () => {
    const s = bootSetupScript()
    for (const t of Object.values(BOOT_TASK)) assert.ok(s.includes(`'${t}'`), t)
    assert.match(s, /RunLevel Highest/)
    assert.ok(!/New-ScheduledTaskTrigger/.test(s), 'no trigger: a task only runs when the hub asks')
    assert.match(s, /S-1-5-32-545:\(OI\)\(CI\)RX/, 'normal users may only read the answer folder')
    for (const t of BOOT_TASKS) {
      const b64 = new RegExp(`'${t.name}', '([A-Za-z0-9+/=]+)'`).exec(s)[1]
      assert.equal(Buffer.from(b64, 'base64').toString('utf16le'), t.command)
    }
    for (const t of Object.values(BOOT_TASK)) assert.ok(bootRemoveScript.includes(t), `uninstall removes ${t}`)
  })
})

describe('the switch', () => {
  test('only on Windows, and says when it is not set up', async () => {
    const L = fakeLaptop()
    const linux = createBootMenu({ run: L.run, platform: 'linux', stateFile: L.stateFile, confFile: L.confFile })
    assert.deepEqual(await linux.status(), { supported: false })
    assert.match((await linux.set(true)).error, /Windows/)
    const { boot, L: M } = make({ tasks: [] })
    const s = await boot.status()
    assert.equal(s.ready, false)
    assert.match(s.message, /Boot-Setup/)
    assert.match((await boot.set(true)).error, /Not set up/)
    assert.ok(!M.calls.some((c) => c.includes('/run')), 'nothing is started when it is not set up')
  })
  test('status reads the laptop', async () => {
    const { boot } = make({ on: true, secureBoot: 'off', entries: 3 })
    assert.deepEqual({ ...(await boot.status()), at: 0 }, { supported: true, ready: true, secureBoot: 'off', entries: 3, on: true, at: 0 })
  })
  test('a laptop that does not answer gives a plain message, not a hang', async () => {
    const { boot } = make({ silent: true })
    assert.match((await boot.status()).error, /did not answer/)
  })
  test('on and off work and are reported honestly', async () => {
    const { boot, L } = make()
    const on = await boot.set(true)
    assert.equal(on.ok, true)
    assert.equal(L.on, true)
    assert.match((await boot.set(true)).message, /already on/)
    const off = await boot.set(false)
    assert.equal(off.ok, true)
    assert.equal(L.on, false)
    assert.match((await boot.set(false)).message, /already off/)
  })
  test('"on" is refused while Secure Boot is on or unknown, and nothing is started', async () => {
    for (const sb of ['on', 'unknown']) {
      const { boot, L } = make({ secureBoot: sb })
      const r = await boot.set(true)
      assert.equal(r.ok, false)
      assert.match(r.message, sb === 'on' ? /Turn Secure Boot off in the BIOS/ : /Could not tell/)
      assert.ok(!L.calls.some((c) => c.includes(BOOT_TASK.on)), 'the on task was never started')
      assert.equal(L.on, false)
    }
    const { boot, L } = make({ secureBoot: 'on', on: true })
    assert.equal((await boot.set(false)).ok, true, 'turning it OFF is always allowed')
    assert.equal(L.on, false)
  })
  test('"on" is refused when rEFInd is not installed', async () => {
    const { boot, L } = make({ entries: 0 })
    const r = await boot.set(true)
    assert.equal(r.ok, false)
    assert.match(r.message, /not installed/)
    assert.ok(!L.calls.some((c) => c.includes(BOOT_TASK.on)))
  })
  test('only a real true or false is accepted', async () => {
    const { boot, L } = make()
    for (const bad of ['true', 1, 0, null, undefined, {}, [true]]) assert.match((await boot.set(bad)).error, /on or off/)
    assert.ok(!L.calls.some((c) => c.includes('/run')))
  })
})

describe('Windows as the default boot choice', () => {
  test('the fixed command edits only the rEFInd settings file, keeps a backup, and never touches the boot order or deletes', () => {
    assert.match(DEFAULT_COMMAND, /refind\.conf/)
    assert.match(DEFAULT_COMMAND, /vibehub-bak/)
    assert.match(DEFAULT_COMMAND, /'timeout 5'/)
    assert.match(DEFAULT_COMMAND, /'default_selection Microsoft'/)
    assert.match(DEFAULT_COMMAND, /mountvol \(\$letter \+ ':'\) \/S/)
    assert.match(DEFAULT_COMMAND, /mountvol \(\$letter \+ ':'\) \/D/, 'the EFI partition is released again')
    assert.ok(!/bcdedit|Remove-Item|\/delete|Format-|Clear-Disk|Set-Disk/i.test(DEFAULT_COMMAND))
    assert.ok(BOOT_TASKS.some((t) => t.name === BOOT_TASK.conf && t.command === DEFAULT_COMMAND))
  })
  test('parseConfState reads the answer', () => {
    assert.deepEqual(parseConfState('{"ok":true,"message":"fine","at":7}'), { ok: true, message: 'fine', at: 7 })
    assert.equal(parseConfState('{"ok":"yes"}').ok, false)
    assert.equal(parseConfState('nope'), null)
  })
  test('works, and reports a failure honestly', async () => {
    const good = make()
    const r = await good.boot.setDefault()
    assert.equal(r.ok, true)
    assert.match(r.message, /default/)
    assert.equal(good.L.confRuns, 1)
    const bad = make({ confOk: false })
    const b = await bad.boot.setDefault()
    assert.equal(b.ok, false)
    assert.match(b.message, /not found/)
  })
  test('needs the setup (the fourth task) and a laptop that answers; only on Windows', async () => {
    const old = make({ tasks: [BOOT_TASK.status, BOOT_TASK.on, BOOT_TASK.off] })
    assert.match((await old.boot.setDefault()).error, /Boot-Setup/)
    assert.ok(!old.L.calls.some((c) => c.includes('/run')))
    const silent = make({ silent: true })
    assert.match((await silent.boot.setDefault()).message, /did not answer/)
    const L = fakeLaptop()
    const linux = createBootMenu({ run: L.run, platform: 'linux', stateFile: L.stateFile, confFile: L.confFile })
    assert.match((await linux.setDefault()).error, /Windows/)
  })
})

describe('the laptop\'s own key (Open-Hub.cmd)', () => {
  test('one "This laptop" key at a time, and the address is always this laptop and the hub\'s port', () => {
    const base = mkdtempSync(join(tmpdir(), 'local-'))
    const auth = createAuth({ file: join(base, 'p.json') })
    auth.add('My phone')
    const a = localLink(auth, 8800)
    const b = localLink(auth, 8800)
    assert.match(a, /^http:\/\/127\.0\.0\.1:8800\/\?k=[A-Za-z0-9_-]{20,}$/)
    assert.notEqual(a, b)
    const mine = auth.list().filter((p) => p.label === LOCAL_LABEL)
    assert.equal(mine.length, 1, 'the old one was forgotten')
    assert.equal(auth.list().length, 2, 'the real phone is untouched')
    const key = new URL(b).searchParams.get('k')
    assert.equal(auth.verify('127.0.0.1', key).ok, true)
    assert.ok(!auth.verify('127.0.0.1', new URL(a).searchParams.get('k')).ok, 'the old key stopped working')
    for (const bad of [0, 70000, 'x', 1.5, null]) assert.throws(() => localLink(auth, bad), /Bad port/)
  })
})

describe('the hub routes', () => {
  let server
  let port
  let key
  let L
  before(async () => {
    const base = mkdtempSync(join(tmpdir(), 'bootroute-'))
    const auth = createAuth({ file: join(base, 'p.json') })
    key = auth.add('t').key
    L = fakeLaptop({ secureBoot: 'on' })
    const boot = createBootMenu({ run: L.run, platform: 'win32', stateFile: L.stateFile, confFile: L.confFile, sleep: async () => {} })
    server = createHub({ config: normalizeConfig({ root: join(base, 'GitHub'), allow: ['loopback'] }), auth, boot })
    await new Promise((r) => server.listen(0, '127.0.0.1', r))
    port = server.address().port
  })
  after(() => server.close())
  const call = (path, body, k = key) => fetch(`http://127.0.0.1:${port}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(k ? { Authorization: `Bearer ${k}` } : {}) }, body: JSON.stringify(body ?? {}) })

  test('needs a paired phone', async () => {
    for (const p of ['/api/boot/state', '/api/boot/set', '/api/boot/default']) assert.equal((await call(p, {}, '')).status, 401, p)
    assert.equal(L.calls.length, 0)
  })
  test('state, a refused "on", a garbage body, and an allowed "off"', async () => {
    const s = await (await call('/api/boot/state')).json()
    assert.deepEqual([s.ready, s.secureBoot, s.on], [true, 'on', false])
    const refused = await call('/api/boot/set', { on: true })
    assert.equal(refused.status, 200)
    assert.equal((await refused.json()).ok, false)
    assert.equal(L.on, false)
    assert.equal((await call('/api/boot/set', { on: 'true' })).status, 400)
    assert.equal((await call('/api/boot/set', {})).status, 400)
    assert.equal((await call('/api/boot/nothing')).status, 404)
    const off = await (await call('/api/boot/set', { on: false })).json()
    assert.equal(off.ok, true)
  })
  test('the default route works for a paired phone', async () => {
    const r = await (await call('/api/boot/default')).json()
    assert.equal(r.ok, true)
    assert.equal(L.confRuns, 1)
  })
  test('a hub without the switch answers 404', async () => {
    const base = mkdtempSync(join(tmpdir(), 'bootroute2-'))
    const auth = createAuth({ file: join(base, 'p.json') })
    const k = auth.add('t').key
    const s2 = createHub({ config: normalizeConfig({ root: join(base, 'GitHub'), allow: ['loopback'] }), auth })
    await new Promise((r) => s2.listen(0, '127.0.0.1', r))
    const res = await fetch(`http://127.0.0.1:${s2.address().port}/api/boot/state`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${k}` }, body: '{}' })
    assert.equal(res.status, 404)
    s2.close()
  })
})

test('the page asks for the switch by name only (no inline code, text only)', () => {
  const js = readFileSync(new URL('../src/web/away.js', import.meta.url), 'utf8')
  assert.ok(js.includes("'/api/boot/state'") && js.includes("'/api/boot/set'") && js.includes("'/api/boot/default'"))
  assert.ok(!/innerHTML|insertAdjacentHTML|eval\(/.test(js))
})

// The scripts run in Windows PowerShell on the laptop. On Linux they cannot be parsed, so this runs only on Windows (the CI job "windows").
test('the PowerShell of the locked tasks, the setup and the removal parses', { skip: process.platform !== 'win32' && 'needs Windows PowerShell' }, () => {
  const check = '$e = $null; $t = $null; [void][System.Management.Automation.Language.Parser]::ParseInput([Console]::In.ReadToEnd(), [ref]$t, [ref]$e); if ($e) { $e | ForEach-Object { $_.Message }; exit 1 }'
  for (const [name, script] of [...BOOT_TASKS.map((t) => [t.name, t.command]), ['setup', bootSetupScript()], ['remove', bootRemoveScript]]) {
    assert.doesNotThrow(() => execFileSync('powershell.exe', ['-NoProfile', '-Command', check], { input: script, stdio: ['pipe', 'pipe', 'pipe'] }), name)
  }
})

describe('Bazzite as the default boot choice', () => {
  test('the fixed command differs from the Windows one only in the choice, with the same backup and safety', () => {
    assert.match(DEFAULT_LINUX_COMMAND, /'default_selection "Bazzite,Fedora"'/)
    assert.ok(!/default_selection Microsoft/.test(DEFAULT_LINUX_COMMAND))
    for (const part of [/refind\.conf/, /vibehub-bak/, /'timeout 5'/, /mountvol \(\$letter \+ ':'\) \/S/, /mountvol \(\$letter \+ ':'\) \/D/]) assert.match(DEFAULT_LINUX_COMMAND, part)
    assert.ok(!/bcdedit|Remove-Item|\/delete|Format-|Clear-Disk|Set-Disk/i.test(DEFAULT_LINUX_COMMAND))
    assert.ok(BOOT_TASKS.some((t) => t.name === BOOT_TASK.confLinux && t.command === DEFAULT_LINUX_COMMAND))
  })
  test('the hub starts the right locked task, and only for the two known words', async () => {
    const { boot, L } = make()
    assert.equal((await boot.setDefault('linux')).ok, true)
    assert.ok(L.calls.some((c) => c.includes('/run') && c.includes(BOOT_TASK.confLinux)))
    for (const bad of ['Bazzite', 'linux; id', '', null, 5, {}]) assert.match((await boot.setDefault(bad)).error, /Windows or Bazzite/)
  })
})

describe('the setup is done in small steps', () => {
  test('every step fits on a Windows command line when encoded (the single big script did not: about 32,700 characters at most)', () => {
    const steps = bootSetupSteps()
    assert.equal(steps.length, BOOT_TASKS.length + 1, 'one step for the folder, one per task')
    for (const s of steps) {
      const encoded = Buffer.from(s, 'utf16le').toString('base64').length
      assert.ok(encoded < 30_000, `a step is ${encoded} characters encoded`)
      assert.match(s, /'ok'\s*$/)
    }
    assert.ok(Buffer.from(bootSetupScript(), 'utf16le').toString('base64').length > 30_000, 'the single script would be too long (this is why there are steps)')
  })
  test('the steps register exactly the tasks, with the same encoded commands, and nothing else', () => {
    const all = bootSetupSteps().join('\n')
    for (const t of BOOT_TASKS) {
      assert.ok(all.includes(`'${t.name}'`), t.name)
      assert.ok(all.includes(Buffer.from(t.command, 'utf16le').toString('base64')), `${t.name} command`)
    }
    assert.equal((all.match(/Register-ScheduledTask/g) || []).length, BOOT_TASKS.length)
    assert.ok(!/bcdedit|Remove-Item|Format-|Clear-Disk/i.test(all))
  })
  test('boot-setup.mjs runs the steps one by one and stops at the first failure', () => {
    const src = readFileSync(join(import.meta.dirname, '..', 'bin', 'boot-setup.mjs'), 'utf8')
    assert.match(src, /bootSetupSteps\(\)/)
    assert.match(src, /process\.exit\(1\)/)
  })
})
