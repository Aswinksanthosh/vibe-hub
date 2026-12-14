#!/usr/bin/env node
// One-time setup for the Boot menu switch (Away tab): creates three locked administrator tasks. Boot-Setup.cmd and install.ps1 run this
// as administrator. Each task runs one fixed command; see src/bootmenu.mjs.
import { bootSetupScript } from '../src/bootmenu.mjs'
import { psEncoded, realRun } from '../src/services.mjs'

if (process.platform !== 'win32') {
  console.log('The boot menu switch only works on Windows.')
  process.exit(1)
}
const r = await realRun('powershell.exe', psEncoded(bootSetupScript()), 60_000)
if (!r.ok || !/ok\s*$/.test(r.out)) {
  console.log(`Could not set up the boot menu switch: ${(r.err || r.out || 'Windows did not confirm.').slice(0, 200)}`)
  process.exit(1)
}
console.log('Boot menu switch is ready: the Away tab can now turn the rEFInd menu on and off.')
console.log('It only works with Secure Boot OFF in the BIOS, and only when rEFInd is installed.')
