'use strict'
// Settings > Power (Bazzite only): power mode, sleep timer, battery charge limit. Shares `api` and `$` (app.js) as page-wide names.
// The page only sends a choice from a fixed list; the hub (src/power.mjs) maps it to fixed commands.
function pSay(text, bad = false) {
  $('hpnote').textContent = text
  $('hpnote').className = bad ? 'hint small-hint bad' : 'hint small-hint'
}

const pLabel = (m) => (m ? (m >= 60 ? `${m / 60} hour${m === 60 ? '' : 's'}` : `${m} minutes`) : 'Never')

function pPaint(s) {
  const m = s.mode || {}
  const sl = s.sleep || {}
  const li = s.limit || {}
  $('hpmodebox').hidden = !m.available
  for (const b of $('hpmode').querySelectorAll('button')) {
    b.hidden = !(m.have || []).includes(b.dataset.mode)
    b.setAttribute('aria-pressed', String(b.dataset.mode === m.current))
    b.disabled = false
  }
  $('hpsleepbox').hidden = !sl.available
  if (sl.available) {
    const sel = $('hpsleep')
    sel.textContent = ''
    if (sl.minutes === null || !sl.choices.includes(sl.minutes)) {
      const o = document.createElement('option')
      o.value = ''
      o.textContent = 'Not set here yet'
      sel.append(o)
    }
    for (const c of sl.choices) {
      const o = document.createElement('option')
      o.value = String(c)
      o.textContent = pLabel(c)
      sel.append(o)
    }
    sel.value = sl.minutes === null ? '' : String(sl.minutes)
    sel.disabled = false
  }
  $('hplimitbox').hidden = !li.available
  for (const b of $('hplimit').querySelectorAll('button')) {
    b.setAttribute('aria-pressed', String(Number(b.dataset.limit) === li.percent))
    b.disabled = false
  }
  const parts = []
  if (m.available) parts.push(`Mode: ${m.current ? { saver: 'power saving', balanced: 'balanced', turbo: 'turbo' }[m.current] : 'unknown'}`)
  if (li.available) parts.push(`Charge limit: ${li.percent}%${li.setup ? '' : ' (setup needed to change it)'}`)
  $('hpstate').textContent = parts.join(' · ')
}

async function loadPower() {
  const s = await api('/api/power/state').catch(() => null)
  $('hpower').hidden = !s || !s.supported
  if (s?.supported) pPaint(s)
}

async function pChange(path, body) {
  pSay('Working...')
  for (const b of $('hpower').querySelectorAll('button, select')) b.disabled = true
  try {
    const r = await api(path, body)
    pPaint(r)
    pSay(r.message || 'Done.')
  } catch (err) {
    pSay(err.message, true)
    loadPower().catch(() => {})
  }
}

for (const b of $('hpmode').querySelectorAll('button')) b.addEventListener('click', () => pChange('/api/power/mode', { mode: b.dataset.mode }))
for (const b of $('hplimit').querySelectorAll('button')) b.addEventListener('click', () => pChange('/api/power/limit', { percent: Number(b.dataset.limit) }))
$('hpsleep').addEventListener('change', () => {
  if ($('hpsleep').value !== '') pChange('/api/power/sleep', { minutes: Number($('hpsleep').value) })
})
