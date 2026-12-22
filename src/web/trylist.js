'use strict'
// The Reference > Try page: a fixed list of repos worth trying, each read by hand, with plain-words notes, search, filters and your own marks.
// The list comes from the hub (src/trylist.mjs). This page only COPIES a command, it never runs one. Your marks (To try / Tried / Skip) are saved on the laptop.
// Shares `api`, `$` (app.js) and `registerTab` (tabs.js) as page-wide names; every name here starts with "tl" so nothing clashes. Text is only set with textContent.
function tlEl(tag, text, cls) {
  const e = document.createElement(tag)
  if (text !== undefined) e.textContent = text
  if (cls) e.className = cls
  return e
}

const TL_RISK = { low: 'Low risk', medium: 'Medium risk', high: 'High risk' }
const TL_MARKS = [['try', 'To try'], ['tried', 'Tried'], ['skip', 'Skip']]
const TL_MARK_FILTERS = [['', 'All'], ['try', 'To try'], ['tried', 'Tried'], ['skip', 'Skip'], ['none', 'Not marked']]
const tlView = { q: '', cat: '', mark: '' }
let tlData = null
let tlList = null
let tlCount = null
let tlStatus = null

const tlLink = (url) => typeof url === 'string' && url.startsWith('https://github.com/')

function tlSay(text, bad) {
  tlStatus.textContent = text
  tlStatus.className = bad ? 'hint bad' : 'hint'
}

// Copies text. The page is plain http (Tailscale), so the clipboard API may be missing: then fall back, and if that fails too, show the text selected so it can be long-pressed.
async function tlCopy(text, note) {
  try {
    if (window.isSecureContext && navigator.clipboard) {
      await navigator.clipboard.writeText(text)
      note.textContent = 'Copied. Paste it in a terminal on the laptop.'
      return
    }
  } catch {
    // fall through to the older way
  }
  const box = tlEl('textarea', undefined, 'tlshare')
  box.value = text
  box.rows = 2
  note.replaceChildren(box)
  box.focus()
  box.select()
  box.setSelectionRange(0, text.length)
  let ok = false
  try {
    ok = document.execCommand('copy')
  } catch {
    ok = false
  }
  if (ok) note.textContent = 'Copied. Paste it in a terminal on the laptop.'
  else note.prepend(tlEl('small', 'Could not copy by itself. Long-press the text below and copy it.'))
}

function tlMatches(it) {
  if (tlView.cat && it.cat !== tlView.cat) return false
  const m = tlData.marks[it.id] || ''
  if (tlView.mark === 'none') {
    if (m) return false
  } else if (tlView.mark && m !== tlView.mark) return false
  const q = tlView.q.trim().toLowerCase()
  if (!q) return true
  return [it.name, it.id, it.what, it.watch, it.license, ...(it.flags || []).map((f) => `${tlData.flags[f]?.label || f} ${tlData.flags[f]?.meaning || ''}`)].join(' ').toLowerCase().includes(q)
}

async function tlSetMark(it, mark) {
  const next = tlData.marks[it.id] === mark ? '' : mark
  try {
    const r = await api('/api/trylist/mark', { id: it.id, mark: next })
    tlData.marks = r.marks
    tlSay('')
  } catch (err) {
    return tlSay(err.message, true)
  }
  tlRender()
}

function tlCard(it) {
  const mark = tlData.marks[it.id] || ''
  const card = tlEl('article', undefined, `tlcard risk-${it.risk}${mark === 'skip' ? ' skipped' : ''}`)
  const h = tlEl('h4')
  if (tlLink(it.url)) {
    const a = tlEl('a', it.name)
    a.href = it.url
    a.target = '_blank'
    a.rel = 'noopener noreferrer'
    h.append(a)
  } else h.textContent = it.name
  card.append(h)

  const tags = tlEl('div', undefined, 'tltags')
  tags.append(tlEl('span', TL_RISK[it.risk] || 'Risk unknown', `tltag tlrisk risk-${it.risk}`))
  tags.append(tlEl('span', it.tokens > 0 ? `about ${Number(it.tokens).toLocaleString('en')} tokens in every chat` : '0 tokens in every chat', 'tltag'))
  tags.append(tlEl('span', it.license || 'licence unknown', 'tltag'))
  tags.append(tlEl('span', `updated ${it.updated}`, 'tltag'))
  card.append(tags)

  if (it.flags?.length) {
    const fl = tlEl('div', undefined, 'tltags')
    for (const f of it.flags) if (tlData.flags[f]) fl.append(tlEl('span', tlData.flags[f].label, 'tltag tlflag'))
    card.append(fl)
  }

  card.append(tlEl('p', it.what, 'tlwhat'))
  const watch = tlEl('p', undefined, 'tlwatch')
  watch.append(tlEl('strong', 'Watch: '), document.createTextNode(it.watch))
  card.append(watch)

  const note = tlEl('div', undefined, 'tlnote')
  note.setAttribute('role', 'status')
  const row = tlEl('div', undefined, 'tlrow')
  const copyText = it.install || (tlLink(it.url) ? it.url : '')
  if (copyText) {
    const c = tlEl('button', it.install ? 'Copy install command' : 'Copy link', 'tlcopy')
    c.type = 'button'
    c.addEventListener('click', () => tlCopy(copyText, note))
    row.append(c)
  }
  for (const [m, label] of TL_MARKS) {
    const b = tlEl('button', label, 'tlmark')
    b.type = 'button'
    b.setAttribute('aria-pressed', String(mark === m))
    b.addEventListener('click', () => tlSetMark(it, m))
    row.append(b)
  }
  card.append(row, note)
  return card
}

function tlRender() {
  tlList.replaceChildren()
  let shown = 0
  for (const c of tlData.cats) {
    const items = tlData.items.filter((it) => it.cat === c.id && tlMatches(it))
    if (!items.length) continue
    shown += items.length
    tlList.append(tlEl('h3', `${c.name} (${items.length})`))
    for (const it of items) tlList.append(tlCard(it))
  }
  if (!shown) tlList.append(tlEl('p', 'Nothing matches. Clear the search or pick All.', 'hint'))
  tlCount.textContent = `${shown} of ${tlData.items.length} shown`
}

/** A dropdown that sets tlView[key]. Compact on a phone, and it works with the phone's own picker. */
function tlSelect(label, key, options) {
  const s = tlEl('select', undefined, 'tlselect')
  s.setAttribute('aria-label', label)
  for (const [value, text] of options) {
    const o = tlEl('option', text)
    o.value = value
    s.append(o)
  }
  s.value = tlView[key]
  s.addEventListener('change', () => {
    tlView[key] = s.value
    tlRender()
  })
  return s
}

function tlBuild(box) {
  box.replaceChildren()
  box.append(tlEl('p', `Read by hand on ${tlData.checked}, never run. This page only copies a command.`, 'hint'))
  const search = tlEl('input', undefined, 'tlsearch')
  search.type = 'search'
  search.placeholder = 'Search name, words or licence'
  search.autocomplete = 'off'
  search.setAttribute('aria-label', 'Search the repos')
  search.addEventListener('input', () => {
    tlView.q = search.value
    tlRender()
  })
  const key = tlEl('details', undefined, 'tlkey')
  key.append(tlEl('summary', 'What the tags mean'))
  key.append(tlEl('p', `${tlData.note} Paste a copied command yourself in a terminal on the laptop.`, 'hint'))
  const dl = tlEl('dl')
  for (const [r, text] of Object.entries(tlData.risks || {})) dl.append(tlEl('dt', TL_RISK[r] || r), tlEl('dd', text))
  for (const f of Object.values(tlData.flags)) dl.append(tlEl('dt', f.label), tlEl('dd', f.meaning))
  key.append(dl)
  const pickers = tlEl('div', undefined, 'tlpick')
  pickers.append(
    tlSelect('Category', 'cat', [['', 'All categories'], ...tlData.cats.map((c) => [c.id, c.name])]),
    tlSelect('Your mark', 'mark', TL_MARK_FILTERS.map(([v, l]) => [v, v === '' ? 'Any mark' : l])),
  )
  tlStatus = tlEl('p', '', 'hint')
  tlStatus.setAttribute('role', 'status')
  tlCount = tlEl('p', '', 'hint')
  tlList = tlEl('div', undefined, 'tllist')
  box.append(
    key,
    search,
    pickers,
    tlCount,
    tlStatus,
    tlList,
  )
  tlRender()
}

async function tlLoad() {
  const box = $('trybox')
  try {
    tlData = await api('/api/trylist')
  } catch (err) {
    return box.replaceChildren(tlEl('p', err.message, 'hint bad'))
  }
  if (tlData.error || !Array.isArray(tlData.items)) return box.replaceChildren(tlEl('p', tlData.error || 'The list could not be read.', 'hint bad'))
  tlBuild(box)
}

registerTab('trylist', tlLoad)
