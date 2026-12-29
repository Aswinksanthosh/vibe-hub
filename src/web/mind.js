'use strict'
// Living AI Mind (/mind) — Hybrid Liquid-Glass Orb + JARVIS Circular Loading Ring.
// Reacts live (<10ms via SSE), auto-reloads on Hub restart, vertical sliding task list synced with todo-me.md.
;(() => {
  const $ = (id) => document.getElementById(id)
  const KEY = new URLSearchParams(location.search).get('k') || ''
  if (KEY && $('hublink')) $('hublink').href = `/?k=${encodeURIComponent(KEY)}`
  if (KEY && $('mindmanifest')) $('mindmanifest').href = `/mind.webmanifest?k=${encodeURIComponent(KEY)}`

  const PALETTES = {
    idle:     { c1: '#22d3ee', c2: '#38bdf8', c3: '#818cf8', pct: 0.14, speed: 0.38, ico: '◎' },
    thinking: { c1: '#c084fc', c2: '#38bdf8', c3: '#f472b6', pct: 0.30, speed: 0.68, ico: '✦' },
    coding:   { c1: '#34d399', c2: '#22d3ee', c3: '#2dd4bf', pct: 0.62, speed: 0.65, ico: '</>' },
    testing:  { c1: '#fbbf24', c2: '#38bdf8', c3: '#fb923c', pct: 0.85, speed: 0.70, ico: '⚡' },
    melting:  { c1: '#f472b6', c2: '#22d3ee', c3: '#c084fc', pct: 0.72, speed: 0.75, ico: '◈' },
    complete: { c1: '#34d399', c2: '#fde047', c3: '#22d3ee', pct: 1.00, speed: 0.50, ico: '✓' },
    error:    { c1: '#fb7185', c2: '#f43f5e', c3: '#c084fc', pct: 0.50, speed: 0.60, ico: '!' },
  }

  const THEMES = new Set(['tasks', 'hybrid', 'jarvis', 'liquid', 'crimson'])
  const landMQ = window.matchMedia('(orientation: landscape)')
  const isLand = () => landMQ.matches

  function loadThemeFor(land) {
    const keyName = land ? 'mind_theme_land' : 'mind_theme'
    const fallback = land ? 'hybrid' : 'tasks'
    try {
      const saved = localStorage.getItem(keyName)
      if (saved && THEMES.has(saved)) return saved
    } catch {}
    return fallback
  }

  let theme = loadThemeFor(isLand())

  function applyTheme(next, save = true) {
    const land = isLand()
    theme = THEMES.has(next) ? next : (land ? 'hybrid' : 'tasks')
    document.body.dataset.theme = theme
    if ($('themeselect')) {
      $('themeselect').value = theme
      $('themeselect').title = land ? 'Landscape theme' : 'Portrait theme'
    }
    if (save) {
      try { localStorage.setItem(land ? 'mind_theme_land' : 'mind_theme', theme) } catch {}
    }
  }
  applyTheme(theme, false)
  $('themeselect')?.addEventListener('change', (e) => applyTheme(e.target.value, true))
  landMQ.addEventListener?.('change', () => applyTheme(loadThemeFor(isLand()), false))

  function themedPalette(ph) {
    const base = PALETTES[ph] || PALETTES.idle
    if (theme === 'crimson') {
      return { ...base, c1: ph === 'complete' ? '#fbbf24' : '#f43f5e', c2: '#fb923c', c3: '#fbbf24' }
    }
    if (theme === 'jarvis') {
      return { ...base, c1: ph === 'testing' ? '#fbbf24' : ph === 'error' ? '#fb7185' : '#38bdf8', c2: '#22d3ee', c3: '#60a5fa' }
    }
    return base
  }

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

  // ---- Background Particle Canvas ----
  const bgCanvas = $('biofield')
  const bgCtx = bgCanvas.getContext('2d')
  const parts = []
  let W = 0, H = 0

  // ---- Hybrid Orb + Circular Loading Ring Canvas ----
  const coreCanvas = $('corecanvas')
  const cCtx = coreCanvas.getContext('2d')
  let cSize = 300

  function resize() {
    W = bgCanvas.width = window.innerWidth
    H = bgCanvas.height = window.innerHeight
    const r = coreCanvas.getBoundingClientRect()
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    cSize = Math.max(180, Math.round(r.width || 300))
    coreCanvas.width = Math.round(cSize * dpr)
    coreCanvas.height = Math.round(cSize * dpr)
    cCtx.setTransform(dpr, 0, 0, dpr, 0, 0)
  }
  resize()
  window.addEventListener('resize', resize, { passive: true })
  if (typeof ResizeObserver === 'function' && $('corewrap')) {
    new ResizeObserver(resize).observe($('corewrap'))
  }

  for (let i = 0; i < 42; i++) {
    parts.push({
      x: Math.random() * W, y: Math.random() * H,
      vx: (Math.random() - 0.5) * 0.32, vy: (Math.random() - 0.5) * 0.32,
      r: 1.2 + Math.random() * 2.2,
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
        r: 1.8 + Math.random() * 3.0,
        hue: colors[i % colors.length],
        life: 52 + Math.random() * 40,
        burst: true,
      })
    }
  }

  function coreCenter() {
    const r = $('corewrap')?.getBoundingClientRect()
    return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : { x: W / 2, y: H * 0.62 }
  }

  function drawCore(t, pal, smoothPct) {
    const cx = cSize / 2
    const cy = cSize / 2
    const R = cSize * 0.44
    cCtx.clearRect(0, 0, cSize, cSize)

    // 1) Outer JARVIS calibration ticks & counter-rotating rings (Hybrid, JARVIS, Crimson)
    if (theme !== 'liquid') {
      cCtx.save()
      cCtx.translate(cx, cy)
      cCtx.rotate(t * 0.14)
      cCtx.strokeStyle = pal.c1 + '44'
      cCtx.lineWidth = 1.2
      for (let i = 0; i < 48; i++) {
        const a = (i / 48) * Math.PI * 2
        const len = i % 6 === 0 ? R * 0.09 : R * 0.04
        cCtx.beginPath()
        cCtx.moveTo(Math.cos(a) * (R * 1.04), Math.sin(a) * (R * 1.04))
        cCtx.lineTo(Math.cos(a) * (R * 1.04 - len), Math.sin(a) * (R * 1.04 - len))
        cCtx.stroke()
      }
      cCtx.restore()

      cCtx.save()
      cCtx.translate(cx, cy)
      cCtx.rotate(-t * 0.42)
      cCtx.strokeStyle = pal.c2 + '58'
      cCtx.lineWidth = 1.8
      cCtx.lineCap = 'round'
      for (const [s, e] of [[0.2, 1.5], [2.4, 3.6], [4.5, 5.6]]) {
        cCtx.beginPath()
        cCtx.arc(0, 0, R * 0.82, s, e)
        cCtx.stroke()
      }
      cCtx.restore()
    }

    // 2) Smooth Circular Loading Progress Ring + Orbiting Spark Head
    cCtx.save()
    cCtx.translate(cx, cy)
    const ringR = theme === 'liquid' ? R * 0.88 : R * 0.91
    cCtx.strokeStyle = 'rgba(148,215,255,0.12)'
    cCtx.lineWidth = 4.5
    cCtx.beginPath()
    cCtx.arc(0, 0, ringR, 0, Math.PI * 2)
    cCtx.stroke()

    const startA = -Math.PI / 2
    const endA = startA + Math.PI * 2 * smoothPct
    cCtx.strokeStyle = pal.c1
    cCtx.lineWidth = 5
    cCtx.lineCap = 'round'
    cCtx.shadowColor = pal.c1
    cCtx.shadowBlur = 14
    cCtx.beginPath()
    cCtx.arc(0, 0, ringR, startA, endA)
    cCtx.stroke()

    cCtx.fillStyle = '#ffffff'
    cCtx.shadowBlur = 16
    cCtx.beginPath()
    cCtx.arc(Math.cos(endA) * ringR, Math.sin(endA) * ringR, 3.6, 0, Math.PI * 2)
    cCtx.fill()
    cCtx.restore()

    // 3) Theme Core: Pure JARVIS Radar + Equalizer OR Silky Liquid-Glass Sphere
    if (theme === 'jarvis') {
      cCtx.save()
      cCtx.translate(cx, cy)
      cCtx.save()
      cCtx.rotate(t * 0.75)
      const grad = cCtx.createConicGradient(0, 0, 0)
      grad.addColorStop(0, pal.c1 + '44')
      grad.addColorStop(0.2, pal.c1 + '00')
      grad.addColorStop(1, pal.c1 + '00')
      cCtx.fillStyle = grad
      cCtx.beginPath()
      cCtx.arc(0, 0, R * 0.76, 0, Math.PI * 2)
      cCtx.fill()
      cCtx.restore()

      cCtx.strokeStyle = pal.c1
      cCtx.lineWidth = 2.2
      cCtx.shadowColor = pal.c1
      cCtx.shadowBlur = 10
      for (let i = 0; i < 36; i++) {
        const a = (i / 36) * Math.PI * 2
        const wave = 0.5 + 0.5 * Math.sin(t * 2.2 + i * 0.65)
        const h = R * (0.04 + wave * 0.085)
        cCtx.beginPath()
        cCtx.moveTo(Math.cos(a) * (R * 0.48), Math.sin(a) * (R * 0.48))
        cCtx.lineTo(Math.cos(a) * (R * 0.48 + h), Math.sin(a) * (R * 0.48 + h))
        cCtx.stroke()
      }

      const core = cCtx.createRadialGradient(0, 0, R * 0.05, 0, 0, R * 0.48)
      core.addColorStop(0, 'rgba(2,10,22,0.9)')
      core.addColorStop(0.84, pal.c1 + '22')
      core.addColorStop(1, 'transparent')
      cCtx.fillStyle = core
      cCtx.beginPath()
      cCtx.arc(0, 0, R * 0.48, 0, Math.PI * 2)
      cCtx.fill()
      cCtx.restore()
      return
    }

    cCtx.save()
    cCtx.translate(cx, cy)
    const sphereR = theme === 'liquid' ? R * 0.77 : R * 0.72

    cCtx.save()
    cCtx.beginPath()
    cCtx.arc(0, 0, sphereR, 0, Math.PI * 2)
    cCtx.clip()

    const base = cCtx.createRadialGradient(-sphereR * 0.25, -sphereR * 0.3, sphereR * 0.05, 0, 0, sphereR * 1.1)
    base.addColorStop(0, '#0f2a52')
    base.addColorStop(1, '#040917')
    cCtx.fillStyle = base
    cCtx.fillRect(-sphereR, -sphereR, sphereR * 2, sphereR * 2)

    cCtx.globalCompositeOperation = 'screen'
    const waves = [
      { col: pal.c1, rx: 0.72, ry: 0.52, ox: Math.cos(t * 0.55) * 0.28, oy: Math.sin(t * 0.42) * 0.24, rot: t * 0.26 },
      { col: pal.c3, rx: 0.78, ry: 0.46, ox: Math.sin(t * 0.48) * 0.30, oy: Math.cos(t * 0.58) * 0.26, rot: -t * 0.32 },
      { col: pal.c2, rx: 0.68, ry: 0.56, ox: Math.cos(t * 0.40 + 2) * 0.22, oy: Math.sin(t * 0.62 + 1) * 0.22, rot: t * 0.22 },
    ]
    for (const w of waves) {
      cCtx.save()
      cCtx.translate(w.ox * sphereR, w.oy * sphereR)
      cCtx.rotate(w.rot)
      const g = cCtx.createRadialGradient(0, 0, 0, 0, 0, sphereR * w.rx)
      g.addColorStop(0, w.col + 'cc')
      g.addColorStop(0.55, w.col + '40')
      g.addColorStop(1, 'transparent')
      cCtx.fillStyle = g
      cCtx.scale(1, w.ry / w.rx)
      cCtx.beginPath()
      cCtx.arc(0, 0, sphereR * w.rx, 0, Math.PI * 2)
      cCtx.fill()
      cCtx.restore()
    }

    // Dark centre halo so 1-word label is always razor-sharp
    cCtx.globalCompositeOperation = 'source-over'
    const vig = cCtx.createRadialGradient(0, 0, 0, 0, 0, sphereR * 0.68)
    vig.addColorStop(0, 'rgba(3,9,24,0.74)')
    vig.addColorStop(0.6, 'rgba(3,9,24,0.32)')
    vig.addColorStop(1, 'transparent')
    cCtx.fillStyle = vig
    cCtx.beginPath()
    cCtx.arc(0, 0, sphereR * 0.68, 0, Math.PI * 2)
    cCtx.fill()

    // Specular glass highlight
    const spec = cCtx.createRadialGradient(-sphereR * 0.34, -sphereR * 0.38, 0, -sphereR * 0.34, -sphereR * 0.38, sphereR * 0.54)
    spec.addColorStop(0, 'rgba(255,255,255,0.30)')
    spec.addColorStop(0.5, 'rgba(255,255,255,0.05)')
    spec.addColorStop(1, 'transparent')
    cCtx.fillStyle = spec
    cCtx.beginPath()
    cCtx.arc(-sphereR * 0.34, -sphereR * 0.38, sphereR * 0.54, 0, Math.PI * 2)
    cCtx.fill()
    cCtx.restore()

    // Crisp glass rim
    cCtx.strokeStyle = pal.c1 + '88'
    cCtx.lineWidth = 1.8
    cCtx.shadowColor = pal.c1
    cCtx.shadowBlur = 12
    cCtx.beginPath()
    cCtx.arc(0, 0, sphereR, 0, Math.PI * 2)
    cCtx.stroke()
    cCtx.restore()
  }

  let animT = 0
  let smoothPct = 0.14
  let lastFrame = performance.now()

  function tick(now) {
    const dt = Math.min(0.05, (now - lastFrame) / 1000)
    lastFrame = now
    const ph = current?.phase || 'idle'
    const pal = themedPalette(ph)
    animT += dt * pal.speed

    const taskPct = (current?.progress?.percent ?? 0) / 100
    const targetPct = ph === 'idle' ? Math.max(0.14, taskPct) : Math.max(pal.pct, taskPct)
    smoothPct += (targetPct - smoothPct) * 0.06
    if (theme !== 'tasks') drawCore(animT, pal, smoothPct)

    // Background plankton & burst sparks
    bgCtx.clearRect(0, 0, W, H)
    const speed = ph === 'coding' || ph === 'melting' ? 0.9 : ph === 'thinking' ? 0.68 : 0.34
    const c = coreCenter()

    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i]
      if (!p.burst && ph === 'thinking') {
        const dx = p.x - c.x, dy = p.y - c.y
        const dist = Math.hypot(dx, dy) || 1
        p.x += (-dy / dist) * 0.2 + p.vx * 0.32
        p.y += (dx / dist) * 0.2 + p.vy * 0.32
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
      bgCtx.beginPath()
      bgCtx.globalAlpha = p.burst ? Math.min(1, p.life / 40) : 0.4
      bgCtx.fillStyle = p.hue
      bgCtx.shadowBlur = 10
      bgCtx.shadowColor = p.hue
      bgCtx.arc(p.x, p.y, p.r, 0, Math.PI * 2)
      bgCtx.fill()
    }
    bgCtx.globalAlpha = 1
    bgCtx.shadowBlur = 0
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
    const prevTop = new Map()
    for (const node of list.children) {
      if (node.dataset.id) prevTop.set(node.dataset.id, node.getBoundingClientRect().top)
    }

    const open = (tasks || []).filter((t) => t.status !== 'done')
    const done = (tasks || []).filter((t) => t.status === 'done')

    doneStrip.textContent = ''
    for (const d of done) {
      const dot = el('span', 'done-dot')
      dot.title = d.title
      doneStrip.appendChild(dot)
    }

    const ph = current?.phase || 'idle'
    const isRunning = ph !== 'idle' && ph !== 'complete'
    const runLabels = { thinking: '✦ Thinking', coding: '</> Coding', testing: '⚡ Testing', melting: '◈ Working', error: '! Error' }
    const focusedId = current?.focusedId || ''
    list.classList.toggle('has-focus', Boolean(focusedId && open.some((t) => t.id === focusedId)))

    list.textContent = ''
    let focusNode = null
    open.forEach((t, i) => {
      const isFocused = focusedId === t.id
      const cls = ['file-card', `is-${t.status}`]
      if (isFocused) cls.push('is-focused')
      if (t.status === 'active' && isRunning) cls.push('is-running')
      if (t.sub) cls.push('is-sub')

      if (ev && ev.at > lastEventAt) {
        if (ev.type === 'add') cls.push(ev.id === t.id ? 'anim-add' : 'anim-nudge')
        else if (ev.type === 'sub' && ev.id === t.id) cls.push('anim-sub')
        else if (ev.type === 'reorder') cls.push('anim-reorder')
        else if (ev.type === 'delete' || ev.type === 'complete') cls.push('anim-nudge')
      }

      const row = el('div', cls.join(' '))
      row.dataset.id = t.id
      row.dataset.tab = `FILE 0${i + 1}`
      row.style.zIndex = String(i + 1)
      if (isFocused) focusNode = row
      else if (ev && ev.at > lastEventAt && ev.id === t.id) focusNode = row
      else if (!focusNode && t.status === 'active') focusNode = row

      row.addEventListener('click', () => {
        post('/api/mind/state', { focusedId: isFocused ? '' : t.id }).catch(() => {})
      })

      const topRow = el('div', 'file-row')
      const orb = el('button', 't-orb')
      orb.type = 'button'
      orb.title = 'Complete'
      orb.addEventListener('click', (e) => {
        e.stopPropagation()
        post('/api/mind/task', { op: 'complete', id: t.id }).catch(() => {})
      })

      const title = el('span', 't-title', t.title)

      const mini = el('div', 't-mini')
      const subBtn = el('button', 't-act', t.sub ? '↖' : '↳')
      subBtn.type = 'button'
      subBtn.title = 'Toggle sub-task'
      subBtn.addEventListener('click', (e) => {
        e.stopPropagation()
        post('/api/mind/task', { op: 'sub', id: t.id }).catch(() => {})
      })

      const delBtn = el('button', 't-act', '×')
      delBtn.type = 'button'
      delBtn.title = 'Remove'
      delBtn.addEventListener('click', (e) => {
        e.stopPropagation()
        post('/api/mind/task', { op: 'delete', id: t.id }).catch(() => {})
      })

      mini.appendChild(subBtn)
      mini.appendChild(delBtn)
      topRow.appendChild(orb)
      topRow.appendChild(title)
      topRow.appendChild(mini)
      row.appendChild(topRow)
      if (t.desc) row.appendChild(el('div', 'file-desc', t.desc))
      list.appendChild(row)
    })

    for (const node of list.children) {
      const oldY = prevTop.get(node.dataset.id)
      if (oldY === undefined) continue
      const dy = oldY - node.getBoundingClientRect().top
      if (Math.abs(dy) > 2) {
        node.style.transition = 'none'
        node.style.transform = `translateY(${dy}px)`
        requestAnimationFrame(() => {
          node.style.transition = 'transform .52s cubic-bezier(.22,1,.36,1)'
          node.style.transform = ''
        })
      }
    }
    if (focusNode) focusNode.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' })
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
    $('demobtn').classList.toggle('on', Boolean(data.demo))
    $('thinkbtn').classList.toggle('on', data.phase === 'thinking')

    const ev = data.lastEvent
    const fresh = Boolean(ev && ev.at > lastEventAt)
    const phaseMap = { idle: 'IDLE', thinking: 'THINKING', coding: 'CODING', testing: 'TESTING', melting: 'FLOW', complete: 'DONE', error: 'ERROR' }
    const phaseText = fresh && ev.type === 'add' ? 'ADDED' : fresh && ev.type === 'complete' ? 'DONE' : fresh && ev.type === 'delete' ? 'REMOVED' : (phaseMap[data.phase] || 'IDLE')
    const phaseIco = fresh && ev.type === 'add' ? '+' : fresh && ev.type === 'complete' ? '✓' : (PALETTES[data.phase]?.ico || '◎')
    const isReady = data.phase === 'idle' || data.phase === 'complete'
    $('moodlabel').textContent = isReady ? 'READY' : phaseText
    if ($('moodico')) $('moodico').textContent = isReady ? '✓' : phaseIco
    if ($('livewrap')) $('livewrap').classList.toggle('is-ready', isReady)
    if ($('livethought')) $('livethought').classList.toggle('is-ready', isReady)
    if ($('ltphase')) $('ltphase').textContent = isReady ? '✓ READY' : `${phaseIco} ${phaseText}`
    if ($('livehead')) {
      $('livehead').textContent = isReady
        ? '✓ Ready — Finished'
        : (data.headline && data.headline !== 'Listening' ? data.headline : 'Working...')
    }
    const sb = $('subblocks')
    if (sb) {
      const steps = Array.isArray(data.steps) ? data.steps : []
      sb.hidden = steps.length === 0
      sb.textContent = ''
      for (const st of steps) {
        const card = el('div', `sub-block is-${st.status || 'pending'}`)
        card.appendChild(el('span', 'sb-spin'))
        card.appendChild(el('span', 'lt-text', st.text))
        sb.appendChild(card)
      }
    }
    if ($('todostage')) {
      $('todostage').classList.toggle('open', Boolean(data.showTodo))
      $('todostage').setAttribute('aria-hidden', data.showTodo ? 'false' : 'true')
    }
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
        emitSparks(c.x, c.y - 30, 40, ['#22d3ee', '#34d399', '#a5f3fc', '#fde047'], 5.8)
      } else if (ev.type === 'complete') {
        emitSparks(c.x, c.y, 44, ['#34d399', '#fde047', '#22d3ee', '#6ee7b7'], 6.2)
        emitSparks(W / 2, 24, 22, ['#34d399', '#fde047'], 4.0)
      } else if (ev.type === 'delete') {
        emitSparks(W / 2, H * 0.18, 26, ['#f472b6', '#c084fc', '#fb7185'], 4.0)
      } else if (ev.type === 'reorder' || ev.type === 'sub') {
        emitSparks(c.x, c.y, 18, ['#c084fc', '#22d3ee'], 3.4)
      }
    }

    if (data.celebrate && data.celebrate.id !== lastCelebrateId) {
      lastCelebrateId = data.celebrate.id
      $('celtitle').textContent = data.celebrate.title || 'Done'
      $('celbox').hidden = false
      emitSparks(W / 2, H / 2, 68, ['#34d399', '#22d3ee', '#fde047', '#c084fc', '#f472b6'], 7.2)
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

  // ---- Dock Controls ----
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
    emitSparks(c.x, c.y, 26, ['#22d3ee', '#34d399', '#f472b6'], 4.6)
    try {
      await post('/api/everything/start', {})
    } catch {
      $('moodlabel').textContent = 'DONE'
      setTimeout(() => b.classList.remove('spin'), 1200)
    }
  })
  $('todostage')?.addEventListener('click', (e) => {
    if (e.target === $('todostage')) post('/api/mind/state', { showTodo: false }).catch(() => {})
  })
  $('celbox').addEventListener('click', () => {
    $('celbox').hidden = true
    post('/api/mind/state', { celebrate: false }).catch(() => {})
  })
  document.addEventListener('dblclick', (e) => {
    if (e.target.closest('button, input, select, a, .file-card')) return
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {})
    else document.documentElement.requestFullscreen?.().catch(() => {})
  })
})()

// One-line AI Slime Bot status sync
;(() => {
  const EMOJIS = {
    idle: '😴',
    thinking: '🤔',
    coding: '⚡',
    testing: '🧪',
    melting: '🔥',
    complete: '✨',
    error: '💥',
  }
  const syncSlime = () => {
    const ph = document.body.dataset.phase || 'idle'
    const em = document.getElementById('slimeemoji')
    const tx = document.getElementById('slimetext')
    const lh = document.getElementById('livehead')
    if (em) em.textContent = EMOJIS[ph] || '✨'
    if (tx && lh && lh.textContent) tx.textContent = lh.textContent.trim()
  }
  new MutationObserver(syncSlime).observe(document.body, { attributes: true, attributeFilter: ['data-phase'] })
  const lh = document.getElementById('livehead')
  if (lh) new MutationObserver(syncSlime).observe(lh, { childList: true, characterData: true, subtree: true })
  syncSlime()
})()

// Standalone /mind: render side-by-side Live Mind canvas + What's Next suggestions from SSE
;(() => {
  const mc = document.getElementById('mindcanvas')
  const mw = document.getElementById('mindwhatsnext')
  if (!mc || !mw) return
  const key = new URLSearchParams(location.search).get('k') || ''
  let lastCanvasSig = ''
  const renderCanvas = (s) => {
    const c = s && s.canvas
    const sig = c && c.title ? JSON.stringify(c) : `idle:${s?.phase || ''}:${s?.headline || ''}`
    if (sig === lastCanvasSig) return
    lastCanvasSig = sig
    if (!c || !c.title) {
      mw.hidden = true
      const head = String(s?.headline || s?.detail || 'Ready — waiting for next chat').trim()
      const ph = s?.phase || 'idle'
      mc.hidden = false
      mc.className = 'mind-canvas' + (ph !== 'idle' && ph !== 'complete' ? ' active' : '')
      mc.innerHTML = ''
      const hdr = document.createElement('div')
      hdr.style.cssText = 'text-align:center;font-size:.9rem;font-weight:800;letter-spacing:.1em;text-transform:uppercase;color:#38bdf8;margin-bottom:14px;'
      hdr.textContent = `✨ Live Mind · ${ph}`
      const big = document.createElement('div')
      big.style.cssText = 'text-align:center;font-size:clamp(1.75rem,7vw,2.5rem);font-weight:800;line-height:1.25;color:#fff;padding:18px 6px;'
      big.textContent = head
      mc.append(hdr, big)
      return
    }
    mc.hidden = false
    mc.className = 'mind-canvas' + (c.status === 'active' ? ' active' : '')
    if (Array.isArray(c.train) && c.train.length) {
      let top = mc.querySelector(':scope > .mc-top')
      let track = mc.querySelector(':scope > .mc-train')
      if (!top || !track) {
        mc.innerHTML = ''
        top = document.createElement('div')
        top.className = 'mc-top'
        track = document.createElement('div')
        track.className = 'mc-train'
        mc.append(top, track)
      }
      top.textContent = c.title
      const existing = new Map()
      for (const el of track.querySelectorAll('.mc-car:not(.is-leaving)')) existing.set(el.dataset.key, el)
      const nextKeys = new Set(c.train.map((t) => t.text))
      for (const [k, el] of existing) {
        if (!nextKeys.has(k)) {
          el.classList.add('is-leaving')
          setTimeout(() => el.remove(), 480)
        }
      }
      for (const car of c.train) {
        const ico = car.status === 'done' ? '✅' : car.status === 'active' ? '⚡' : '⬜'
        let el = existing.get(car.text)
        if (el) {
          el.className = `mc-car is-${car.status} is-stay`
          el.textContent = `${ico} ${car.text}`
        } else {
          el = document.createElement('div')
          el.dataset.key = car.text
          el.className = `mc-car is-${car.status}`
          el.textContent = `${ico} ${car.text}`
          track.appendChild(el)
        }
      }
      let doneEl = mc.querySelector(':scope > .mc-done')
      if (c.status === 'done') {
        if (!doneEl) {
          doneEl = document.createElement('div')
          doneEl.className = 'mc-done'
          doneEl.textContent = '✓ Done'
          mc.appendChild(doneEl)
        }
      } else if (doneEl) {
        doneEl.remove()
      }
    } else {
      mc.innerHTML = ''
      const top = document.createElement('div')
      top.className = 'mc-top'
      top.textContent = c.title
      mc.appendChild(top)
      if (Array.isArray(c.columns) && c.columns.length) {
        const arr = document.createElement('div')
        arr.className = 'mc-arrow'
        arr.textContent = '↓'
        mc.appendChild(arr)
        const cols = document.createElement('div')
        cols.className = 'mc-cols'
        for (const col of c.columns) {
          const box = document.createElement('div')
          box.className = 'mc-col'
          const h = document.createElement('h4')
          h.textContent = col.heading || ''
          box.appendChild(h)
          const ul = document.createElement('ul')
          for (const it of (col.items || [])) {
            const li = document.createElement('li')
            li.textContent = it
            ul.appendChild(li)
          }
          box.appendChild(ul)
          cols.appendChild(box)
        }
        mc.appendChild(cols)
      }
      if (c.status === 'done') {
        const d = document.createElement('div')
        d.className = 'mc-done'
        d.textContent = '✓ Done'
        mc.appendChild(d)
      }
    }
    const items = Array.isArray(c.next) ? c.next : []
    if (items.length) {
      mw.hidden = false
      mw.innerHTML = '<div class="mw-hdr">👉 What\'s Next</div>'
      const list = document.createElement('div')
      list.className = 'mw-list'
      for (const it of items) {
        const row = document.createElement('div')
        row.className = 'mw-item'
        row.textContent = it
        list.appendChild(row)
      }
      mw.appendChild(list)
    } else {
      mw.hidden = true
    }
  }
  let cEs = null
  const connectCanvas = () => {
    try {
      if (cEs) cEs.close()
      cEs = new EventSource(key ? `/api/mind/stream?k=${encodeURIComponent(key)}` : '/api/mind/stream')
      cEs.onmessage = (ev) => { try { renderCanvas(JSON.parse(ev.data)) } catch {} }
    } catch {}
  }
  connectCanvas()
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && (!cEs || cEs.readyState === EventSource.CLOSED)) connectCanvas()
  })
})()
