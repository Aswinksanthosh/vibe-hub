'use strict'
// The thin row under the laptop name, on every page: battery and plug, and a chip with the power mode chosen last (tap it to pick another).
// It asks the light route /api/pc/header (no PowerShell except the cached battery check). Windows does not tell us the real slider,
// so the chip shows the mode chosen here last; a laptop without the PC module (or without a battery) just shows less.
;(() => {
  const PCK = window.PCK
  if (!PCK) return
  const row = document.getElementById('hstat')
  if (!row) return
  const MODES = [
    ['saver', 'Efficiency', '🍃'],
    ['balanced', 'Balanced', '⚖️'],
    ['gaming', 'Performance', '⚡'],
  ]
  const bat = document.getElementById('hbat')
  const chip = document.getElementById('hmode')
  const menu = document.getElementById('hmenu')
  let shown = ''

  function paint(d) {
    const b = d && d.battery
    bat.hidden = !b
    if (b) {
      bat.textContent = (b.onBattery ? '🔋 ' : '🔌 ') + b.percent + '% · ' + (b.onBattery ? 'on battery' : 'plugged in')
      bat.classList.toggle('low', !!b.onBattery && b.percent <= 20)
    }
    const m = MODES.find((x) => x[0] === (d && d.mode))
    shown = m ? m[0] : ''
    chip.textContent = m ? m[2] + ' ' + m[1] : '⚡ Power mode'
    row.hidden = false
    for (const x of menu.children) x.setAttribute('aria-pressed', String(x.dataset.mode === shown))
  }

  async function refresh() {
    try {
      paint(await PCK.call('/api/header'))
    } catch (err) {
      if (err && err.status === 404) row.hidden = true // no PC controls on this laptop
    }
  }

  for (const [k, label, ic] of MODES) {
    const b = document.createElement('button')
    b.type = 'button'
    b.dataset.mode = k
    b.textContent = ic + ' ' + label
    b.addEventListener('click', async () => {
      menu.hidden = true
      chip.setAttribute('aria-expanded', 'false')
      try {
        await PCK.call('/api/do', { action: 'mode_' + k })
        PCK.say(label + ' mode is on.')
      } catch (err) {
        PCK.say(err.code === 'pin' ? 'Open Remote PC and enter your PIN first.' : err.message, true)
      }
      refresh()
    })
    menu.append(b)
  }
  chip.addEventListener('click', () => {
    menu.hidden = !menu.hidden
    chip.setAttribute('aria-expanded', String(!menu.hidden))
  })
  document.addEventListener('click', (e) => {
    if (!menu.hidden && !row.contains(e.target)) {
      menu.hidden = true
      chip.setAttribute('aria-expanded', 'false')
    }
  })
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && refresh())
  setInterval(() => document.visibilityState === 'visible' && refresh(), 60_000)
  refresh()
})()
