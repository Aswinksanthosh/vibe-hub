#!/usr/bin/env node
// Sets the admin PIN. install.ps1 pipes the PIN in on stdin (never on the command line). Run from an administrator window.
import { mkdirSync, writeFileSync } from 'node:fs'
import { adminDir, PIN_RE, hashPin, pinFile } from '../admin/pin.mjs'

let pin = ''
process.stdin.setEncoding('utf8')
for await (const chunk of process.stdin) pin += chunk
pin = pin.trim()
if (!PIN_RE.test(pin)) {
  console.error('The PIN must be 6 to 12 digits.')
  process.exit(1)
}
mkdirSync(adminDir(), { recursive: true })
writeFileSync(pinFile(), `${JSON.stringify(hashPin(pin))}\n`)
console.log('Admin PIN saved.')
