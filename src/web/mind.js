'use strict'
// Living Bioluminescent AI Mind (/mind) — zero-scroll, ultra-minimal, sensory micro-animations.
// Reacts live (<50ms via SSE) to add, reorder, sub-task, delete, complete, thinking, and celebration events.
;(() => {
  const $ = (id) => document.getElementById(id)
  const RING_CIRC = 2 * Math.PI * 118
  const KEY = new URLSearchParams(location.search).get('k') || ''
  if (KEY && $('hublink')) $('hublink').href = `/?k=${encodeURIComponent(KEY)}`

  let current = null
  let lastEventAt = 0
  let lastCelebrateId = 0
  let serverBoot = ''
  let es = null

  async function post(path, body = {}) {
    const headers = { 'Content-Type': 'application/json' }
    if (KEY) headers.Authorization = `Bearer ${KEY}`
    const r = await fetch(path, { method: 'POST', headers, body: JSON.stringify(body) })
    const d = await r.json().catch(() => ({}))
    if (!r.ok) throw new Error(d.error || 'Error')
    return d
  }

  // ---- Bioluminescent Canvas: Ambient Plankton + Thinking Synapses + Event Embers ----
  const canvas = $('biofield')
  const ctx = canvas.getContext('2d')
  const parts = []
  let W = 0, H = 0
  function resize() {
    W = canvas.width = window.innerWidth
    H = canvas.height = window.innerHeight
  }
  resize()
  window.addEventListener('resize', resize, { passive: true })

  for (let i = 0; i < 46; i++) {
    parts.push({
      x: Math.random() * W, y: Math.random() * H,
      vx: (Math.random() - 0.5) * 0.4, vy: (Math.random() - 0.5) * 0.4,
      r: 1.3 + Math.random() * 2.5,
      hue: i % 3 === 0 ? '#22d3ee' : i % 3 === 1 ? '#34d399' : '#c084fc',
      life: 0, burst: false,
    })
  }

  function emitSparks(x, y, count, colors, speed = 4.5) {
    for (let i = 0; i < count; i++) {
      const a = (Math.PI * 2 * i) / count + Math.random() * 0.35
      const sp = 1.4 + Math.random() * speed
      parts.push({
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        r: 1.8 + Math.random() * 3.2,
        hue: colors[i % colors.length],
        life: 55 + Math.random() * 45,
        burst: true,
      })
    }
  }

  function coreCenter() {
    const r = $('corewrap')?.getBoundingClientRect()
    return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : { x: W / 2, y: H * 0.65 }
  }

  function tick() {
    ctx.clearRect(0, 0, W, H)
    const ph = current?.phase || 'idle'
    const speed = ph === 'coding' || ph === 'melting' ? 2.4 : ph === 'thinking' ? 1.6 : 0.9
    const c = coreCenter()

    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i]
      if (!p.burst && ph === 'thinking') {
        // Gently swirl ambient sparks around the thinking core
        const dx = p.x - c.x, dy = p.y - c.y
        const dist = Math.hypot(dx, dy) || 1
        p.x += (-dy / dist) * 0.55 + p.vx * 0.5
        p.y += (dx / dist) * 0.55 + p.vy * 0.5
      } else {
        p.x += p.vx * (p.burst ? 1 : speed)
        p.y += p.vy * (p.burst ? 1 : speed)
      }
      if (p.burst) {
        p.vx *= 0.96
        p.vy *= 0.96
        p.life -= 1
        if (p.life <= 0) { parts.splice(i, 1); continue }
      } else {
        if (p.x < 0) p.x = W
        if (p.x > W) p.x = 0
        if (p.y < 0) p.y = H
        if (p.y > H) p.y = 0
      }
      ctx.beginPath()
      ctx.globalAlpha = p.burst ? Math.min(1, p.life / 40) : 0.44
      ctx.fillStyle = p.hue
      ctx.shadowBlur = 12
      ctx.shadowColor = p.hue
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1
    ctx.shadowBlur = 0
    requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)

  function el(tag, cls, text) {
    const n = document.createElement(tag)
    if (cls) n.className = cls
    if (text !== undefined) n.textContent = text
    return n
  }

  function renderTasks(tasks, ev) {
    const list = $('tasklist')
    const doneStrip = $('donestrip')
    const prevLeft = new Map()
    for (const node of list.children) {
      if (node.dataset.id) prevLeft.set(node.dataset.id, node.getBoundingClientRect().left)
    }

    const open = (tasks || []).filter((t) => t.status !== 'done')
    const done = (tasks || []).filter((t) => t.status === 'done')

    // Completed tasks shrink into glowing emerald dots along the top edge
    doneStrip.textContent = ''
    for (const d of done) {
      const dot = el('span', 'done-dot')
      dot.title = d.title
      doneStrip.appendChild(dot)
    }

    // Horizontal sliding strip of clean task pills
    list.textContent = ''
    let focusNode = null
    open.forEach((t) => {
      const cls = ['t-row', `is-${t.status}`]
      if (t.sub) cls.push('is-sub')

      if (ev && ev.at > lastEventAt) {
        if (ev.type === 'add') cls.push(ev.id === t.id ? 'anim-add' : 'anim-nudge')
        else if (ev.type === 'sub' && ev.id === t.id) cls.push('anim-sub')
        else if (ev.type === 'reorder') cls.push('anim-reorder')
        else if (ev.type === 'delete' || ev.type === 'complete') cls.push('anim-nudge')
      }

      const row = el('div', cls.join(' '))
      row.dataset.id = t.id
      if (ev && ev.at > lastEventAt && ev.id === t.id) focusNode = row
      else if (!focusNode && t.status === 'active') focusNode = row

      const orb = el('button', 't-orb')
      orb.type = 'button'
      orb.title = 'Complete'
      orb.addEventListener('click', () => post('/api/mind/task', { op: 'complete', id: t.id }).catch(() => {}))

      const title = el('span', 't-title', t.title)

      const mini = el('div', 't-mini')
      const subBtn = el('button', 't-act', t.sub ? '↖' : '↳')
      subBtn.type = 'button'
      subBtn.title = 'Toggle sub-task'
      subBtn.addEventListener('click', () => post('/api/mind/task', { op: 'sub', id: t.id }).catch(() => {}))

      const delBtn = el('button', 't-act', '×')
      delBtn.type = 'button'
      delBtn.title = 'Remove'
      delBtn.addEventListener('click', () => post('/api/mind/task', { op: 'delete', id: t.id }).catch(() => {}))

      mini.appendChild(subBtn)
      mini.appendChild(delBtn)
      row.appendChild(orb)
      row.appendChild(title)
      row.appendChild(mini)
      list.appendChild(row)
    })

    // Horizontal FLIP elastic glide on reorder / promotion
    for (const node of list.children) {
      const oldX = prevLeft.get(node.dataset.id)
      if (oldX === undefined) continue
      const dx = oldX - node.getBoundingClientRect().left
      if (Math.abs(dx) > 2) {
        node.style.transition = 'none'
        node.style.transform = `translateX(${dx}px)`
        requestAnimationFrame(() => {
          node.style.transition = 'transform .52s cubic-bezier(.22,1,.36,1)'
          node.style.transform = ''
        })
      }
    }
    if (focusNode) focusNode.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' })
  }

  function paint(data) {
    if (data.bootId) {
      if (!serverBoot) serverBoot = data.bootId
      else if (serverBoot !== data.bootId) {
        location.reload()
        return
      }
    }
    current = data
    document.body.dataset.phase = data.phase || 'idle'
    const pct = data.progress?.percent ?? 0
    $('pctnum').textContent = `${pct}%`
    $('ringprog').style.strokeDashoffset = String(RING_CIRC * (1 - pct / 100))
    $('demobtn').classList.toggle('on', Boolean(data.demo))
    $('thinkbtn').classList.toggle('on', data.phase === 'thinking')

    const ev = data.lastEvent
    const fresh = Boolean(ev && ev.at > lastEventAt)
    const phaseMap = { idle: 'IDLE', thinking: 'THINKING', coding: 'CODING', testing: 'TESTING', melting: 'FLOW', complete: 'DONE', error: 'ERROR' }
    const phaseText = fresh && ev.type === 'add' ? 'ADDED' : fresh && ev.type === 'complete' ? 'DONE' : fresh && ev.type === 'delete' ? 'REMOVED' : (phaseMap[data.phase] || 'IDLE')
    $('moodlabel').textContent = phaseText
    renderTasks(data.tasks, ev)

    if (fresh) {
      lastEventAt = ev.at
      const c = coreCenter()
      const wrap = $('corewrap')
      if (wrap) {
        wrap.classList.remove('pop', 'shake')
        void wrap.offsetWidth
        if (ev.type === 'add' || ev.type === 'complete') wrap.classList.add('pop')
        else if (data.phase === 'error') wrap.classList.add('shake')
      }
      if (ev.type === 'add') {
        emitSparks(c.x, c.y - 30, 42, ['#22d3ee', '#34d399', '#a5f3fc', '#fde047'], 6.2)
      } else if (ev.type === 'complete') {
        emitSparks(c.x, c.y, 46, ['#34d399', '#fde047', '#22d3ee', '#6ee7b7'], 6.8)
        emitSparks(W / 2, 24, 24, ['#34d399', '#fde047'], 4.2)
      } else if (ev.type === 'delete') {
        emitSparks(W / 2, H * 0.18, 28, ['#f472b6', '#c084fc', '#fb7185'], 4.2)
      } else if (ev.type === 'reorder' || ev.type === 'sub') {
        emitSparks(c.x, c.y, 20, ['#c084fc', '#22d3ee'], 3.6)
      }
    }

    if (data.celebrate && data.celebrate.id !== lastCelebrateId) {
      lastCelebrateId = data.celebrate.id
      $('celpct').textContent = `${data.celebrate.percent ?? pct}%`
      $('celtitle').textContent = data.celebrate.title || 'Complete'
      $('celbox').hidden = false
      emitSparks(W / 2, H / 2, 72, ['#34d399', '#22d3ee', '#fde047', '#c084fc', '#f472b6'], 7.5)
    } else if (!data.celebrate) {
      $('celbox').hidden = true
    }
  }

  // ---- Split-Second Live SSE (auto-reconnects + auto-reloads on Hub restart) ----
  function connectSSE() {
    if (es) { try { es.close() } catch {} }
    es = new EventSource(KEY ? `/api/mind/stream?k=${encodeURIComponent(KEY)}` : '/api/mind/stream')
    es.onopen = () => $('livedot').classList.remove('off')
    es.onmessage = (e) => { try { paint(JSON.parse(e.data)) } catch {} }
    es.onerror = () => $('livedot').classList.add('off')
  }
  connectSSE()
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && (!es || es.readyState === EventSource.CLOSED)) connectSSE()
  })

  // ---- Whisper Icon Controls ----
  $('demobtn').addEventListener('click', () => post('/api/mind/demo', {}).catch(() => {}))
  $('thinkbtn').addEventListener('click', () => {
    const next = current?.phase === 'thinking' ? 'idle' : 'thinking'
    post('/api/mind/state', { phase: next }).catch(() => {})
  })
  $('nextdonebtn').addEventListener('click', () => post('/api/mind/task', { op: 'complete' }).catch(() => {}))
  $('addtoggle').addEventListener('click', () => {
    $('addsheet').hidden = false
    $('addinput').focus()
  })
  $('addclose').addEventListener('click', () => ($('addsheet').hidden = true))
  $('addform').addEventListener('submit', (e) => {
    e.preventDefault()
    const v = $('addinput').value.trim()
    if (!v) return
    $('addinput').value = ''
    $('addsheet').hidden = true
    post('/api/mind/task', { op: 'add', title: v }).catch(() => {})
  })
  $('updateallbtn').addEventListener('click', async () => {
    const b = $('updateallbtn')
    b.classList.add('spin')
    document.body.dataset.phase = 'melting'
    $('moodlabel').textContent = 'UPDATING'
    const c = coreCenter()
    emitSparks(c.x, c.y, 28, ['#22d3ee', '#34d399', '#f472b6'], 4.8)
    try {
      await post('/api/update-all/start', {})
    } catch {
      $('moodlabel').textContent = 'DONE'
      setTimeout(() => b.classList.remove('spin'), 1200)
    }
  })
  $('celbox').addEventListener('click', () => {
    $('celbox').hidden = true
    post('/api/mind/state', { celebrate: false }).catch(() => {})
  })
})()
