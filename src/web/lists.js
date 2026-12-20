'use strict'
// The Checklist and Repos parts of the Project Manager tab. Both are small Markdown lists in the private vault (todo.md, repos.md), so you can edit
// them here AND an AI can edit the same file ("add this to the checklist"). This page only reads, shows and saves through /api/lists/*.
// Every text is shown with textContent; the only link made is an http(s) address found in the item (or owner/name for a repository).
const Lists = (() => {
  const KINDS = {
    todo: { root: 'pm-todo', checks: true, single: true, placeholder: 'Add something to do…', addCat: 'Add a category' },
    repos: { root: 'pm-repos', checks: false, single: true, placeholder: 'Name of the repo…', addCat: 'Add a group' },
  }
  const state = {}
  // one plain list (no category cards) while the file has just one section
  const isSingle = (kind) => !!KINDS[kind].single && state[kind].model.cats.length === 1
  const h = (tag, cls, text) => {
    const e = document.createElement(tag)
    if (cls) e.className = cls
    if (text !== undefined) e.textContent = text
    return e
  }
  const plain = (s) => String(s).replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/[*_`]/g, '')
  const today = () => {
    const d = new Date()
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  }
  const linkOf = (kind, it) => {
    const m = /https?:\/\/[^\s)\]>]+/.exec([it.title, ...it.notes].join(' '))
    if (m) return m[0]
    return kind === 'repos' && /^[\w.-]+\/[\w.-]+$/.test(it.title) ? `https://github.com/${it.title}` : ''
  }
  const shortNote = (it) => {
    const first = plain((it.notes[0] || '').replace(/^\s*[-*]\s*/, ''))
    return first.length > 110 ? first.slice(0, 108) + '…' : first
  }

  // a repo to try: the first note that is just an http(s) address is its link, the other notes are its 1-2 sentence description
  const URL_ONLY = /^https?:\/\/[^\s]+$/
  const repoParts = (it) => {
    const notes = it.notes.map((n) => n.trim())
    const i = notes.findIndex((n) => URL_ONLY.test(n))
    const link = i >= 0 ? notes[i] : linkOf('repos', it)
    return { link, desc: notes.filter((n, k) => k !== i && n).map(plain).join(' ') }
  }
  // a task can point at a repo to try: one note line "Repo: <name>"
  const repoOf = (it) => {
    const n = it.notes.find((x) => /^Repo: /.test(x.trim()))
    return n ? n.trim().slice(6).trim() : ''
  }
  const setRepo = (it, name) => {
    it.notes = it.notes.filter((x) => !/^Repo: /.test(x.trim()))
    if (name) it.notes.unshift('Repo: ' + name)
  }
  const repoNames = () => ((state.repos && state.repos.model) || { cats: [] }).cats.flatMap((c) => c.items.map((i) => i.title))

  function setStatus(kind, text, bad) {
    const p = $(KINDS[kind].root).querySelector('.lstatus')
    if (!p) return
    p.textContent = text
    p.classList.toggle('bad', !!bad)
  }

  // ---- saving: a short pause after the last change, one save at a time ---------------------------
  function queueSave(kind) {
    const st = state[kind]
    setStatus(kind, 'Saving…')
    clearTimeout(st.timer)
    st.timer = setTimeout(() => flush(kind), 600)
  }
  async function flush(kind) {
    const st = state[kind]
    if (st.saving) {
      st.again = true
      return
    }
    st.saving = true
    st.timer = 0
    try {
      const r = await api('/api/lists/save', { kind, rev: st.rev, model: st.model })
      st.rev = r.rev
      const n = r.ahead
      setStatus(kind, r.note || 'Saved.' + (n ? ` ${n} saved change${n === 1 ? ' is' : 's are'} not on GitHub yet: push the vault-01 repository.` : r.committed ? ' Committed on this laptop.' : ''))
    } catch (err) {
      if (/changed on the laptop/.test(err.message)) {
        await load(kind)
        setStatus(kind, err.message, true)
      } else setStatus(kind, err.message, true)
    }
    st.saving = false
    if (st.again) {
      st.again = false
      flush(kind)
    }
  }
  const changed = (kind) => {
    queueSave(kind)
    render(kind, true)
  }

  async function load(kind) {
    const st = (state[kind] ||= {})
    try {
      const d = await api('/api/lists/get', { kind })
      st.rev = d.rev
      st.model = d.model
      st.error = ''
    } catch (err) {
      st.error = err.message
    }
    render(kind)
  }

  // ---- drawing ------------------------------------------------------------------------------------
  function render(kind, keepStatus) {
    const st = state[kind]
    const spec = KINDS[kind]
    const root = $(spec.root)
    const old = keepStatus ? root.querySelector('.lstatus') : null
    const oldText = old ? old.textContent : ''
    const oldBad = old ? old.classList.contains('bad') : false
    root.textContent = ''
    if (st.error) {
      const c = h('div', 'card')
      c.append(h('p', 'hint', st.error))
      root.append(c)
      return
    }
    root.append(h('p', 'lstatus hint small-hint'))
    if (keepStatus) setStatus(kind, oldText, oldBad)
    st.model.cats.forEach((cat, ci) => root.append(catCard(kind, cat, ci)))
    if (!isSingle(kind)) root.append(addCatForm(kind))
  }

  function catCard(kind, cat, ci) {
    const st = state[kind]
    const spec = KINDS[kind]
    const card = h('section', 'card lcat')
    const open = spec.checks ? cat.items.filter((i) => !i.done) : cat.items
    const done = spec.checks ? cat.items.filter((i) => i.done) : []
    if (!isSingle(kind)) {
      const head = h('div', 'lcat-head')
      head.append(h('h3', '', cat.name), h('span', 'lcount', spec.checks ? `${done.length} / ${cat.items.length}` : String(cat.items.length)))
      const pen = h('button', 'mini', '✎')
      pen.type = 'button'
      pen.setAttribute('aria-label', `Edit the category ${cat.name}`)
      head.append(pen)
      card.append(head)
      const catForm = catEditor(kind, ci)
      catForm.hidden = true
      pen.addEventListener('click', () => (catForm.hidden = !catForm.hidden))
      card.append(catForm)
      for (const t of cat.text) card.append(h('p', 'hint small-hint', plain(t)))
    }
    const ul = h('ul', 'litems')
    for (const it of open) ul.append(itemEl(kind, ci, it, false))
    card.append(ul)
    if (done.length) {
      const d = h('details', 'ldone')
      d.append(h('summary', '', `Done (${done.length})`))
      const dl = h('ul', 'ldonelist')
      for (const it of done) dl.append(itemEl(kind, ci, it, true))
      d.append(dl)
      card.append(d)
    }
    card.append(addForm(kind, cat))
    return card
  }

  function itemEl(kind, ci, it, isDone) {
    const spec = KINDS[kind]
    const li = h('li', 'litem' + (isDone ? ' is-done' : ''))
    li._item = it
    if (!isDone) {
      const grip = h('button', 'ldrag', '⠿')
      grip.type = 'button'
      grip.setAttribute('aria-label', 'Hold and drag to move')
      grip.addEventListener('pointerdown', (e) => startDrag(kind, li, e))
      li.append(grip)
    }
    if (spec.checks) {
      const box = h('button', 'lcheck', it.done ? '✔' : '')
      box.type = 'button'
      box.setAttribute('role', 'checkbox')
      box.setAttribute('aria-checked', String(it.done))
      box.setAttribute('aria-label', (it.done ? 'Mark not done: ' : 'Mark done: ') + plain(it.title))
      box.addEventListener('click', () => {
        it.done = !it.done
        changed(kind)
      })
      li.append(box)
    }
    const txt = h('div', 'ltxt')
    const view = { ...it, notes: it.notes.filter((n) => !/^Repo: /.test(n.trim())) }
    if (kind === 'repos') {
      // name on top; tap it to open a 1-2 sentence description and the link
      const { link, desc } = repoParts(it)
      const d = h('details', 'lrepo')
      d.dataset.title = it.title
      d.append(h('summary', 'ltitle', plain(it.title)), h('p', 'lnote', desc || 'No description yet. Tap the pencil to add one.'))
      if (/^https?:\/\//.test(link)) {
        const a = h('a', 'lopen', 'Open the link ↗')
        a.href = link
        a.target = '_blank'
        a.rel = 'noopener noreferrer'
        d.append(a)
      }
      txt.append(d)
    } else {
      txt.append(h('span', 'ltitle', plain(it.title)))
      if (it.meta) txt.append(h('span', 'lmeta', it.meta))
      const rn = repoOf(it)
      if (rn) {
        const chip = h('button', 'lchip', '🔗 ' + rn)
        chip.type = 'button'
        chip.setAttribute('aria-label', 'Show the repo ' + rn)
        chip.addEventListener('click', () => window.PM?.openRepo(rn))
        txt.append(chip)
      }
      const note = shortNote(view)
      if (note) txt.append(h('span', 'lnote', note))
      if (view.notes.length > 1 || (view.notes[0] || '').length > 110) {
        const more = h('details', 'lmore')
        more.append(h('summary', '', 'More'))
        const pre = h('div', 'lmore-text')
        pre.textContent = view.notes.map((n) => plain(n.replace(/^\s*[-*]\s*/, '• '))).join('\n')
        more.append(pre)
        txt.append(more)
      }
    }
    li.append(txt)
    const url = kind === 'repos' ? '' : linkOf(kind, view)
    if (url) {
      const a = h('a', 'lgo', '↗')
      a.href = url
      a.target = '_blank'
      a.rel = 'noopener noreferrer'
      a.setAttribute('aria-label', 'Open the link')
      li.append(a)
    }
    const pen = h('button', 'mini', '✎')
    pen.type = 'button'
    pen.setAttribute('aria-label', 'Edit: ' + plain(it.title))
    const form = itemEditor(kind, ci, it)
    form.hidden = true
    pen.addEventListener('click', () => (form.hidden = !form.hidden))
    li.append(pen, form)
    return li
  }

  function field(label, input) {
    const l = h('label', 'lfield')
    l.append(h('span', '', label), input)
    return l
  }
  const btn = (text, cls, onClick) => {
    const b = h('button', cls || 'mini2', text)
    b.type = 'button'
    if (onClick) b.addEventListener('click', onClick)
    return b
  }
  // two taps to delete: the first tap changes the button, it goes back after a few seconds
  function confirmBtn(text, onConfirm) {
    const b = btn(text, 'mini2 danger')
    let armed = 0
    b.addEventListener('click', () => {
      if (armed) {
        clearTimeout(armed)
        onConfirm()
        return
      }
      b.textContent = 'Tap again to delete'
      armed = setTimeout(() => {
        armed = 0
        b.textContent = text
      }, 4000)
    })
    return b
  }

  function itemEditor(kind, ci, it) {
    const st = state[kind]
    const f = h('form', 'ledit')
    const title = h('input')
    title.maxLength = 200
    title.value = it.title
    const isRepo = kind === 'repos'
    const notes = h('textarea')
    notes.rows = isRepo ? 3 : 5
    const parts = isRepo ? repoParts(it) : null
    notes.value = isRepo ? parts.desc : it.notes.filter((n) => !/^Repo: /.test(n.trim())).join('\n')
    if (isRepo) notes.maxLength = 300
    const link = h('input')
    link.type = 'url'
    link.maxLength = 300
    link.placeholder = 'https://github.com/…'
    link.value = isRepo ? (URL_ONLY.test(parts.link) ? parts.link : '') : ''
    const meta = h('input')
    meta.maxLength = 120
    meta.value = it.meta
    const repoPick = h('select')
    if (!isRepo) {
      const none = h('option', '', 'No repo')
      none.value = ''
      repoPick.append(none)
      const cur = repoOf(it)
      for (const n of [...new Set([cur, ...repoNames()].filter(Boolean))]) {
        const o = h('option', '', n)
        o.value = n
        o.selected = n === cur
        repoPick.append(o)
      }
    }
    const where = h('select')
    st.model.cats.forEach((c, k) => {
      const o = h('option', '', c.name)
      o.value = String(k)
      o.selected = k === ci
      where.append(o)
    })
    f.append(
      ...(isRepo
        ? [field('Name', title), field('Link', link), field('What it is (1 or 2 sentences)', notes)]
        : [field('Title', title), field('Notes (one per line)', notes), field('Small label (a date or a tag)', meta), field('Repo to try (optional)', repoPick)]),
      ...(isSingle(kind) ? [] : [field('Category', where)]))
    const row = h('div', 'lrow')
    const save = h('button', 'primary', 'Save')
    save.type = 'submit'
    const step = (dir) => {
      const list = st.model.cats[ci].items
      const i = list.indexOf(it)
      const same = (x) => (KINDS[kind].checks ? !x.done : true)
      let j = i + dir
      while (j >= 0 && j < list.length && !same(list[j])) j += dir
      if (j < 0 || j >= list.length) return
      ;[list[i], list[j]] = [list[j], list[i]]
      changed(kind)
    }
    row.append(save, btn('Cancel', 'mini2', () => (f.hidden = true)), btn('▲ Up', 'mini2', () => step(-1)), btn('▼ Down', 'mini2', () => step(1)),
      confirmBtn('Delete', () => {
        const list = st.model.cats[ci].items
        list.splice(list.indexOf(it), 1)
        changed(kind)
      }))
    f.append(row)
    f.addEventListener('submit', (e) => {
      e.preventDefault()
      const t = title.value.replace(/\*\*/g, '').trim()
      if (!t) return setStatus(kind, 'An item needs a title.', true)
      it.title = t
      if (isRepo) {
        const l = link.value.trim()
        if (l && !URL_ONLY.test(l)) return setStatus(kind, 'The link must start with http:// or https://', true)
        it.notes = [l, notes.value.replace(/\s+/g, ' ').trim()].filter(Boolean)
      } else {
        const keep = it.notes.filter((x) => /^Repo: /.test(x.trim()))
        it.notes = notes.value.split('\n').map((x) => x.trimEnd()).filter((x) => x.trim()).slice(0, 39)
        it.notes.unshift(...keep)
        setRepo(it, repoPick.value)
        it.meta = meta.value.trim()
      }
      const to = Number(where.value)
      if (to !== ci) {
        const from = st.model.cats[ci].items
        from.splice(from.indexOf(it), 1)
        st.model.cats[to].items.push(it)
      }
      changed(kind)
    })
    return f
  }

  function addRepoForm(kind, cat) {
    const f = h('form', 'ladd lrepoadd')
    const name = h('input')
    name.maxLength = 200
    name.placeholder = 'Name of the repo…'
    name.setAttribute('aria-label', 'Name of the repo')
    const link = h('input')
    link.type = 'url'
    link.maxLength = 300
    link.placeholder = 'Link (https://…)'
    link.setAttribute('aria-label', 'Link')
    const desc = h('textarea')
    desc.rows = 2
    desc.maxLength = 300
    desc.placeholder = 'What it is, in 1 or 2 sentences'
    desc.setAttribute('aria-label', 'What it is')
    const b = h('button', 'primary', 'Add')
    b.type = 'submit'
    f.append(name, link, desc, b)
    f.addEventListener('submit', (e) => {
      e.preventDefault()
      const t = name.value.replace(/\*\*/g, '').trim()
      if (!t) return
      const l = link.value.trim()
      if (l && !URL_ONLY.test(l)) return setStatus(kind, 'The link must start with http:// or https://', true)
      cat.items.unshift({ done: false, title: t, meta: '', notes: [l, desc.value.replace(/\s+/g, ' ').trim()].filter(Boolean) })
      changed(kind)
    })
    return f
  }

  function addForm(kind, cat) {
    if (kind === 'repos') return addRepoForm(kind, cat)
    const f = h('form', 'ladd')
    const input = h('input')
    input.maxLength = 200
    input.placeholder = KINDS[kind].placeholder
    input.setAttribute('aria-label', `Add to ${cat.name}`)
    const b = h('button', 'primary', 'Add')
    b.type = 'submit'
    f.append(input, b)
    f.addEventListener('submit', (e) => {
      e.preventDefault()
      const t = input.value.replace(/\*\*/g, '').trim()
      if (!t) return
      cat.items.push({ done: false, title: t, meta: KINDS[kind].checks ? `added ${today()}` : '', notes: [] })
      changed(kind)
    })
    return f
  }

  function catEditor(kind, ci) {
    const st = state[kind]
    const cats = st.model.cats
    const f = h('form', 'ledit')
    const name = h('input')
    name.maxLength = 60
    name.value = cats[ci].name
    f.append(field('Category name', name))
    const row = h('div', 'lrow')
    const save = h('button', 'primary', 'Rename')
    save.type = 'submit'
    const swap = (dir) => {
      const j = ci + dir
      if (j < 0 || j >= cats.length) return
      ;[cats[ci], cats[j]] = [cats[j], cats[ci]]
      changed(kind)
    }
    row.append(save, btn('◀ Up', 'mini2', () => swap(-1)), btn('▶ Down', 'mini2', () => swap(1)))
    if (!cats[ci].items.length) row.append(confirmBtn('Delete category', () => {
      cats.splice(ci, 1)
      changed(kind)
    }))
    f.append(row)
    f.addEventListener('submit', (e) => {
      e.preventDefault()
      const n = name.value.replace(/^#+\s*/, '').trim()
      if (!n) return setStatus(kind, 'A category needs a name.', true)
      if (cats.some((c, k) => k !== ci && c.name.toLowerCase() === n.toLowerCase())) return setStatus(kind, `There is already a category called "${n}".`, true)
      cats[ci].name = n
      changed(kind)
    })
    return f
  }

  function addCatForm(kind) {
    const st = state[kind]
    const f = h('form', 'ladd lcatadd')
    const input = h('input')
    input.maxLength = 60
    input.placeholder = KINDS[kind].addCat + '…'
    input.setAttribute('aria-label', KINDS[kind].addCat)
    const b = h('button', 'primary', 'Add')
    b.type = 'submit'
    f.append(input, b)
    f.addEventListener('submit', (e) => {
      e.preventDefault()
      const n = input.value.replace(/^#+\s*/, '').trim()
      if (!n) return
      if (st.model.cats.length >= 12) return setStatus(kind, 'At most 12 categories.', true)
      if (st.model.cats.some((c) => c.name.toLowerCase() === n.toLowerCase())) return setStatus(kind, `There is already a category called "${n}".`, true)
      st.model.cats.push({ name: n, text: [], items: [] })
      changed(kind)
    })
    return f
  }

  // ---- dragging: hold the grip and move; the list re-orders live, also into another category ------
  function startDrag(kind, li, e) {
    if (e.button > 0) return
    e.preventDefault()
    const root = $(KINDS[kind].root)
    li.classList.add('dragging')
    const move = (ev) => {
      const y = ev.clientY
      if (y < 70) window.scrollBy(0, -12)
      else if (y > innerHeight - 70) window.scrollBy(0, 12)
      for (const el of document.elementsFromPoint(ev.clientX, y)) {
        if (el === li || li.contains(el) || !root.contains(el)) continue
        const over = el.closest('li.litem:not(.is-done)')
        if (over && over !== li) {
          const r = over.getBoundingClientRect()
          over.parentElement.insertBefore(li, y < r.top + r.height / 2 ? over : over.nextSibling)
          return
        }
        const card = el.closest('.lcat')
        if (card) {
          const ul = card.querySelector('ul.litems')
          const r = ul.getBoundingClientRect()
          if (y < r.top || !ul.children.length) ul.prepend(li)
          else if (y > r.bottom) ul.append(li)
          return
        }
      }
    }
    const up = () => {
      document.removeEventListener('pointermove', move)
      document.removeEventListener('pointerup', up)
      document.removeEventListener('pointercancel', up)
      li.classList.remove('dragging')
      const st = state[kind]
      const cats = st.model.cats
      const dones = cats.map((c) => (KINDS[kind].checks ? c.items.filter((i) => i.done) : []))
      root.querySelectorAll('.lcat').forEach((card, k) => {
        cats[k].items = [...card.querySelectorAll('ul.litems > li.litem')].map((x) => x._item).concat(dones[k])
      })
      changed(kind)
    }
    document.addEventListener('pointermove', move)
    document.addEventListener('pointerup', up)
    document.addEventListener('pointercancel', up)
  }

  // open one repo's description (used by the repo chip on a task)
  function openRepo(name) {
    const el = [...$(KINDS.repos.root).querySelectorAll('details.lrepo')].find((d) => d.dataset.title === name)
    if (el) {
      el.open = true
      el.scrollIntoView({ block: 'center' })
    }
  }

  return { load, openRepo, pending: (kind) => !!(state[kind] && (state[kind].saving || state[kind].timer)) }
})()
