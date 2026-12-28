'use strict'
// Living Bioluminescent AI Mind frontend (/mind).
// Connects to GET /api/mind/stream via SSE for <50ms updates, animates bioluminescent particles + FLIP task reordering,
// and shows the Congratulation Complete Profile overlay on milestones. Zero innerHTML.
;(() => {
  const $ = (id) => document.getElementById(id)
  const RING_CIRC = 2 * Math.PI * 112
  let lastCelebrateId = 0
  let current = null

  // The pairing key lives in the address (?k=KEY), never stored in localStorage.
  const KEY = new URLSearchParams(location.search).get('k') || ''
  const hubLink = document.querySelector('a.pill-btn[href="/"]')
  if (KEY && hubLink) hubLink.href = `/?k=${encodeURIComponent(KEY)}`

  async function post(path, body = {}) {
    const headers = { 'Content-Type': 'application/json' }
    if (KEY) headers.Authorization = `Bearer ${KEY}`
    const r = await fetch(path, { method: 'POST', headers, body: JSON.stringify(body) })
    const d = await r.json().catch(() => ({}))
    if (!r.ok) throw new Error(d.error || 'Request failed.')
    return d
  }

  // ---- Bioluminescent 60fps Canvas Particle Field ----
  const canvas = $('biofield')
  const ctx = canvas.getContext('2d')
  const particles = []
  let W = 0, H = 0
  function resize() {
    W = canvas.width = window.innerWidth
    H = canvas.height = window.innerHeight
  }
  resize()
  window.addEventListener('resize', resize, { passive: true })

  for (let i = 0; i < 42; i++) {
    particles.push({
      x: Math.random() * W,
      y: Math.random() * H,
      vx: (Math.random() - 0.5) * 0.45,
      vy: (Math.random() - 0.5) * 0.45,
      r: 1.5 + Math.random() * 2.8,
      hue: i % 3 === 0 ? '#22d3ee' : i % 3 === 1 ? '#34d399' : '#a78bfa',
      life: 0,
      burst: false,
    })
  }

  function spawnBurst() {
    const cx = W / 2, cy = H / 2
    const colors = ['#34d399', '#22d3ee', '#fde047', '#a78bfa', '#e879f9']
    for (let i = 0; i < 64; i++) {
      const a = (Math.PI * 2 * i) / 64 + Math.random() * 0.2
      const sp = 2.4 + Math.random() * 6.5
      particles.push({
        x: cx, y: cy,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        r: 2.2 + Math.random() * 3.5,
        hue: colors[i % colors.length],
        life: 90 + Math.random() * 45,
        burst: true,
      })
    }
  }

  function tick() {
    ctx.clearRect(0, 0, W, H)
    const fast = current && ['coding', 'melting', 'testing'].includes(current.phase) ? 2.1 : 1
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i]
      p.x += p.vx * (p.burst ? 1 : fast)
      p.y += p.vy * (p.burst ? 1 : fast)
      if (p.burst) {
        p.vx *= 0.97
        p.vy *= 0.97
        p.life -= 1
        if (p.life <= 0) { particles.splice(i, 1); continue }
      } else {
        if (p.x < 0) p.x = W
        if (p.x > W) p.x = 0
        if (p.y < 0) p.y = H
        if (p.y > H) p.y = 0
      }
      ctx.beginPath()
      ctx.globalAlpha = p.burst ? Math.min(1, p.life / 45) : 0.42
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

  // ---- FLIP Smooth Self-Reordering Task Queue ----
  function el(tag, cls, text) {
    const n = document.createElement(tag)
    if (cls) n.className = cls
    if (text !== undefined) n.textContent = text
    return n
  }

  function renderTasks(tasks) {
    const list = $('tasklist')
    const prevPos = new Map()
    for (const node of list.children) {
      if (node.dataset.id) prevPos.set(node.dataset.id, node.getBoundingClientRect().top)
    }

    list.textContent = ''
    for (const t of tasks || []) {
      const card = el('div', `task-card is-${t.status}`)
      card.dataset.id = t.id

      const orb = el('button', 'task-orb', t.status === 'done' ? '✓' : t.status === 'active' ? '●' : '')
      orb.type = 'button'
      orb.title = t.status === 'done' ? 'Completed' : 'Mark complete'
      orb.addEventListener('click', () => t.status !== 'done' && post('/api/mind/task', { op: 'complete', id: t.id }).catch(() => {}))

      const body = el('div', 'task-body')
      body.appendChild(el('div', 'task-title', t.title))
      const meta = el('div', 'task-meta')
      if (t.status === 'active') meta.appendChild(el('span', 'tag live', 'IN PROGRESS'))
      if (t.pinned) meta.appendChild(el('span', 'tag pin', 'PINNED'))
      if (t.tag) meta.appendChild(el('span', 'tag', t.tag))
      meta.appendChild(el('span', '', `P${t.priority}`))
      body.appendChild(meta)

      const acts = el('div', 'task-actions')
      if (t.status !== 'done') {
        const pin = el('button', 'icon-btn', t.pinned ? '★' : '☆')
        pin.type = 'button'
        pin.title = 'Pin to top'
        pin.addEventListener('click', () => post('/api/mind/task', { op: 'pin', id: t.id }).catch(() => {}))
        acts.appendChild(pin)

        if (t.status === 'pending') {
          const go = el('button', 'icon-btn', '▶')
          go.type = 'button'
          go.title = 'Focus this task now'
          go.addEventListener('click', () => post('/api/mind/task', { op: 'activate', id: t.id }).catch(() => {}))
          acts.appendChild(go)
        }
      }

      card.appendChild(orb)
      card.appendChild(body)
      card.appendChild(acts)
      list.appendChild(card)
    }

    // Apply FLIP transform for smooth gliding reorder
    for (const node of list.children) {
      const oldTop = prevPos.get(node.dataset.id)
      if (oldTop === undefined) continue
      const newTop = node.getBoundingClientRect().top
      const dy = oldTop - newTop
      if (Math.abs(dy) > 2) {
        node.style.transition = 'none'
        node.style.transform = `translateY(${dy}px)`
        requestAnimationFrame(() => {
          node.style.transition = 'transform .52s cubic-bezier(.22,1,.36,1)'
          node.style.transform = ''
        })
      }
    }
  }

  function paint(data) {
    current = data
    document.body.dataset.phase = data.phase || 'idle'
    $('phasepill').textContent = (data.phase || 'idle').toUpperCase()
    $('headline').textContent = data.headline || 'Standing by'
    $('detail').textContent = data.detail || ''

    const pct = data.progress?.percent ?? 0
    $('pctnum').textContent = `${pct}%`
    $('pctsub').textContent = `${data.progress?.done ?? 0} / ${data.progress?.total ?? 0} tasks`
    $('ringprog').style.strokeDashoffset = String(RING_CIRC * (1 - pct / 100))

    $('statdone').textContent = String(data.stats?.completedToday ?? 0)
    $('statstreak').textContent = String(data.stats?.streak ?? 0)
    $('demobtn').textContent = data.demo ? 'Stop Simulation' : 'Simulate AI Mind'

    renderTasks(data.tasks)

    if (data.celebrate && data.celebrate.id !== lastCelebrateId) {
      lastCelebrateId = data.celebrate.id
      $('celtitle').textContent = data.celebrate.title || 'All Tasks Complete!'
      $('celsub').textContent = data.celebrate.subtitle || ''
      $('celpct').textContent = `${data.celebrate.percent ?? pct}%`
      $('celdone').textContent = String(data.stats?.completedToday ?? 0)
      $('celstreak').textContent = String(data.stats?.streak ?? 0)
      $('celbox').hidden = false
      spawnBurst()
    } else if (!data.celebrate) {
      $('celbox').hidden = true
    }
  }

  // ---- Split-Second Live SSE Connection ----
  function connect() {
    const url = KEY ? `/api/mind/stream?k=${encodeURIComponent(KEY)}` : '/api/mind/stream'
    const es = new EventSource(url)
    es.onopen = () => {
      $('livedot').classList.remove('off')
      $('statsync').textContent = 'LIVE'
    }
    es.onmessage = (ev) => {
      try { paint(JSON.parse(ev.data)) } catch {}
    }
    es.onerror = () => {
      $('livedot').classList.add('off')
      $('statsync').textContent = 'RETRY'
    }
  }
  connect()

  // ---- User 20% Controls ----
  $('demobtn').addEventListener('click', () => post('/api/mind/demo', {}).catch(() => {}))
  $('celebratebtn').addEventListener('click', () => post('/api/mind/state', { celebrate: true, celebrateTitle: 'Awesome Progress!' }).catch(() => {}))
  $('celclose').addEventListener('click', () => {
    $('celbox').hidden = true
    post('/api/mind/state', { celebrate: false }).catch(() => {})
  })
  $('nextdonebtn').addEventListener('click', () => post('/api/mind/task', { op: 'complete' }).catch(() => {}))
  $('reorderbtn').addEventListener('click', () => {
    const pending = (current?.tasks || []).filter((t) => t.status === 'pending')
    if (!pending.length) return
    const pick = pending[pending.length - 1]
    post('/api/mind/task', { op: 'reorder', id: pick.id, priority: 10 }).catch(() => {})
  })
  $('addform').addEventListener('submit', (e) => {
    e.preventDefault()
    const input = $('addinput')
    const title = input.value.trim()
    if (!title) return
    input.value = ''
    post('/api/mind/task', { op: 'add', title }).catch(() => {})
  })
})()
