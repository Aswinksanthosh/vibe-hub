'use strict'
// The Reference tab: Links, Tasks (at most 5) and Repos, read from the vault's links.md, todo.md and repos.md. Read only.
// Shares `api`, `$` (app.js) and `registerTab` (tabs.js) as page-wide names. Text is always set with textContent (never as HTML).
function refEl(tag, text, cls) {
  const e = document.createElement(tag)
  if (text !== undefined) e.textContent = text
  if (cls) e.className = cls
  return e
}

function refItem(title, note, url) {
  const li = refEl('li')
  if (url) {
    const a = refEl('a', title)
    a.href = url
    a.target = '_blank'
    a.rel = 'noopener noreferrer'
    li.append(a)
  } else li.append(refEl('strong', title))
  if (note) li.append(refEl('small', note))
  return li
}

const TAG_COLOURS = 8

function siteOf(url) {
  try {
    return new URL(url, location.href).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

// Links: one card per link, grouped by category; each category has its own colour (in the order of links.md), a letter badge, the site name and an arrow.
function refLinks(box, cats, empty) {
  box.replaceChildren()
  if (!cats.length) return box.append(refEl('p', empty, 'hint'))
  cats.forEach((c, n) => {
    const group = refEl('section', undefined, `lgroup tag-${n % TAG_COLOURS}`)
    group.append(refEl('h3', c.name))
    const grid = refEl('div', undefined, 'lcards')
    for (const i of c.items) {
      const a = refEl('a', undefined, 'lcard')
      a.href = i.url
      a.target = '_blank'
      a.rel = 'noopener noreferrer'
      const body = refEl('span', undefined, 'lbody')
      body.append(refEl('strong', i.title))
      if (i.note) body.append(refEl('small', i.note, 'lnote'))
      const site = i.url.startsWith('/') ? 'this Hub' : siteOf(i.url)
      if (site) body.append(refEl('small', site, 'lsite'))
      a.append(refEl('span', [...i.title][0]?.toUpperCase() || '?', 'lbadge'), body, refEl('span', '\u2197', 'larrow'))
      grid.append(a)
    }
    group.append(grid)
    box.append(group)
  })
}

// one colour per category (eight colours that all work on the dark page), in the order the categories appear in the file.
// A long heading such as 'Design (from "a video title")' shows only the part before the bracket; the full text is the tooltip.
const shortName = (name) => name.split(' (')[0].trim() || name

// Repos: a row of tap-to-filter chips (All + one per category), then every repo with a coloured tag of its category.
function refRepos(box, cats) {
  box.replaceChildren()
  if (!cats.length) return box.append(refEl('p', 'No repos yet. Add "- [ ] **owner/name** - note" lines under a "## Category" heading in repos.md.', 'hint'))
  const chips = refEl('div', undefined, 'chips')
  const groups = []
  const tagOf = (c) => `tag-${cats.indexOf(c) % TAG_COLOURS}`
  const pick = (name) => {
    for (const c of chips.children) c.setAttribute('aria-pressed', String((c.dataset.cat || '') === name))
    for (const g of groups) g.el.hidden = name !== '' && g.name !== name
  }
  const all = refEl('button', `All (${cats.reduce((n, c) => n + c.items.length, 0)})`, 'chip')
  all.type = 'button'
  all.dataset.cat = ''
  all.addEventListener('click', () => pick(''))
  chips.append(all)
  for (const c of cats) {
    const b = refEl('button', `${shortName(c.name)} (${c.items.length})`, `chip ${tagOf(c)}`)
    b.type = 'button'
    b.title = c.name
    b.dataset.cat = c.name
    b.addEventListener('click', () => pick(c.name))
    chips.append(b)
  }
  box.append(chips)
  for (const c of cats) {
    const wrap = refEl('div', undefined, `group ${tagOf(c)}`)
    const ul = refEl('ul')
    for (const i of c.items) {
      const li = refItem(i.name, i.note)
      li.prepend(refEl('span', shortName(c.name), `tag ${tagOf(c)}`))
      ul.append(li)
    }
    const h = refEl('h3', shortName(c.name))
    h.title = c.name
    wrap.append(h, ul)
    box.append(wrap)
    groups.push({ name: c.name, el: wrap })
  }
  pick('')
}

// the Diary App and PR Plan (served by this Hub from your vault) are links now, not big cards; the Projects board stays a card in Code > Services
function hubLinks() {
  const k = encodeURIComponent(key)
  return {
    name: 'On this laptop',
    items: [
      { title: 'Diary App', url: `/diary/?k=${k}`, note: 'Your diary, straight from the vault. Nothing is copied or sent anywhere.' },
      { title: 'PR Plan', url: `/prplan/?k=${k}`, note: 'Your PR pathway notes, from the vault.' },
    ],
  }
}

// Tasks: the first five open tasks. Each has a delete button: the first tap asks "Delete?", the second tap deletes (it goes back to normal after 4 seconds).
function refTasks(d) {
  const box = $('reftasks')
  box.replaceChildren()
  if (!d.tasks.length) return box.append(refEl('p', 'Nothing to do. Add "- [ ] something" lines to todo.md in your vault.', 'hint'))
  const ul = refEl('ul', undefined, 'tasks')
  for (const text of d.tasks) {
    const li = refEl('li', undefined, 'task')
    const del = refEl('button', '\u00d7', 'taskdel')
    del.type = 'button'
    del.setAttribute('aria-label', `Delete: ${text}`)
    let armed = 0
    del.addEventListener('click', async () => {
      if (!armed) {
        armed = setTimeout(() => {
          armed = 0
          del.textContent = '\u00d7'
          del.classList.remove('sure')
        }, 4000)
        del.textContent = 'Delete?'
        del.classList.add('sure')
        return
      }
      clearTimeout(armed)
      del.disabled = true
      try {
        const r = await api('/api/reference/delete-task', { text })
        refTasks(r)
        if (r.saved === false) $('reftasks').append(refEl('p', 'Deleted from todo.md, but the vault could not save a git commit for it.', 'hint small-hint'))
      } catch (err) {
        del.disabled = false
        del.textContent = '\u00d7'
        del.classList.remove('sure')
        box.append(refEl('p', err.message, 'hint bad'))
      }
    })
    li.append(refEl('span', text, 'tasktext'), del)
    ul.append(li)
  }
  box.append(ul)
  if (d.moreTasks) box.append(refEl('p', `${d.moreTasks} more in todo.md (only the first 5 show here).`, 'hint small-hint'))
}

async function refLoad() {
  const boxes = [$('reflinks'), $('reftasks'), $('refrepos')]
  let d
  try {
    d = await api('/api/reference')
  } catch (err) {
    for (const b of boxes) b.replaceChildren(refEl('p', err.message, 'hint bad'))
    return
  }
  if (d.error) {
    for (const b of boxes) b.replaceChildren(refEl('p', d.error, 'hint bad'))
    return
  }
  refLinks($('reflinks'), [hubLinks(), ...d.links], 'No links yet. Add a file named links.md to your private vault: a "## Category" heading, then one line per link like "- [Name](https://example.com) - note".')
  refTasks(d)
  refRepos($('refrepos'), d.repos)
}

registerTab('reference', refLoad)

// The 4th button in the bottom bar opens Remote PC. Its address (it holds a key) is never in this repository: it is the link named "Remote PC" in links.md in your private vault.
async function remoteTab() {
  const a = $('remotetab')
  if (!a) return
  try {
    const d = await api('/api/reference')
    const item = (d.links || []).flatMap((c) => c.items).find((i) => /^remote\s*pc$/i.test(i.title))
    if (!item) return
    a.href = item.url
    a.hidden = false
  } catch {
    // no vault or no links.md: the button just stays hidden
  }
}
remoteTab()
