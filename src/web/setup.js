'use strict'
// Setup checklist & progress bar on Code > Setup (#setupcard).
// Calls POST /api/setup/check and draws a progress bar + green/amber/red ticks + sub-checks + Fix it yourself hints.
;(() => {
  const box = document.getElementById('setupbox')
  const btn = document.getElementById('setuprefresh')
  const state = document.getElementById('setupstate')
  if (!box) return

  function el(tag, cls, text) {
    const n = document.createElement(tag)
    if (cls) n.className = cls
    if (text !== undefined) n.textContent = text
    return n
  }

  function render(data) {
    box.textContent = ''
    const pct = Math.max(0, Math.min(100, Number(data.percent) || 0))
    const head = el('div', 'setup-head')
    head.appendChild(el('strong', '', `${data.done} of ${data.total} features complete`))
    head.appendChild(el('span', 'setup-pct', `${pct}% (${data.stepDone}/${data.stepTotal} checks)`))
    box.appendChild(head)

    const bar = el('div', 'setup-bar')
    bar.setAttribute('role', 'progressbar')
    bar.setAttribute('aria-valuemin', '0')
    bar.setAttribute('aria-valuemax', '100')
    bar.setAttribute('aria-valuenow', String(pct))
    const fill = el('div', 'setup-fill')
    fill.style.width = `${pct}%`
    bar.appendChild(fill)
    box.appendChild(bar)

    const list = el('div', 'setup-list')
    for (const item of data.items || []) {
      const det = el('details', `setup-item setup-${item.state}`)
      if (item.state !== 'ok') det.open = false
      const sum = el('summary', 'setup-sum')
      const badge = el('span', `setup-tick tick-${item.state}`, item.state === 'ok' ? '✓' : item.state === 'partial' ? '!' : '✗')
      sum.appendChild(badge)
      sum.appendChild(el('span', 'setup-name', item.name))
      sum.appendChild(el('span', 'setup-sub', item.summary))
      det.appendChild(sum)

      const ul = el('ul', 'setup-steps')
      for (const s of item.steps || []) {
        const li = el('li', s.ok ? 'step-ok' : 'step-no')
        li.appendChild(el('span', 'step-ic', s.ok ? '✓' : '✗'))
        li.appendChild(el('span', '', s.label))
        ul.appendChild(li)
      }
      det.appendChild(ul)

      if (!item.ok && item.fix) {
        const fix = el('div', 'setup-fix')
        fix.appendChild(el('strong', '', 'How to fix: '))
        fix.appendChild(el('span', '', item.fix))
        det.appendChild(fix)
      }
      list.appendChild(det)
    }
    box.appendChild(list)
  }

  async function load() {
    if (state) state.textContent = 'Checking installed features on this laptop...'
    if (btn) btn.disabled = true
    try {
      const data = await api('/api/setup/check', {})
      render(data)
      if (state) state.textContent = ''
    } catch (err) {
      if (state) state.textContent = err.message || 'Could not check laptop setup.'
    } finally {
      if (btn) btn.disabled = false
    }
  }

  btn?.addEventListener('click', load)
  registerTab('setup', load)
})()
