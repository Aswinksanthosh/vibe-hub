// Living Bioluminescent AI Mind — real-time SSE state engine for Vibe Hub (/mind).
// 80% controlled by Antigravity / scripts via POST /api/mind/*, 20% user controls (pin, quick-add, celebrate, demo).
// Persists locally in ~/.vibehub/mind.json (never in GitHub).

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

const PHASES = new Set(['idle', 'thinking', 'coding', 'testing', 'melting', 'complete', 'error'])
const STATUSES = new Set(['pending', 'active', 'done'])

function todoParts(line) {
  const clean = line.replace(/^\s*(?:\d+\.|-\s*\[[ xX]\])\s*/, '')
  const bold = clean.match(/\*\*(.+?)\*\*/)
  const parts = clean.split(/\s+[—–]\s+/)
  const title = (bold ? bold[1] : parts[0]).replace(/[`*_]/g, '').trim().slice(0, 64)
  const desc = (parts.length > 1 ? parts.slice(1).join(' — ') : '').replace(/[`*_]/g, '').trim().slice(0, 220)
  return { title, desc }
}

export function parseTodoMe(text) {
  const out = []
  let idx = 0
  for (const line of String(text || '').split(/\r?\n/)) {
    const m = line.match(/^\s*(?:(\d+)\.|-\s*\[([ xX])\])\s+(.+)$/)
    if (!m) continue
    const done = m[2] ? m[2].toLowerCase() === 'x' : false
    const { title, desc } = todoParts(m[3])
    if (!title) continue
    idx += 1
    out.push({ id: `todo_${idx}`, title, desc, status: done ? 'done' : 'pending', priority: Math.max(1, 11 - idx), pinned: false, sub: false, tag: 'Todo' })
  }
  const firstOpen = out.find((t) => t.status === 'pending')
  if (firstOpen) firstOpen.status = 'active'
  return out
}

function updateTodoFile(todoFile, op, title) {
  if (!todoFile || !existsSync(todoFile) || !title) return
  try {
    const raw = readFileSync(todoFile, 'utf8')
    const eol = raw.includes('\r\n') ? '\r\n' : '\n'
    const lines = raw.split(/\r?\n/)
    const needle = title.toLowerCase()
    if (op === 'add') {
      const exists = lines.some((l) => todoParts(l).title.toLowerCase() === needle)
      if (exists) return
      let lastNum = 0
      let insertAt = lines.length
      lines.forEach((l, i) => {
        const m = l.match(/^\s*(\d+)\.\s+/)
        if (m) {
          lastNum = Math.max(lastNum, Number(m[1]))
          insertAt = i + 1
        }
      })
      lines.splice(insertAt, 0, `${lastNum + 1}. **${title}**`)
      writeFileSync(todoFile, lines.join(eol))
    } else if (op === 'complete' || op === 'delete') {
      const next = []
      let removed = false
      for (const l of lines) {
        if (!removed && /^\s*(?:\d+\.|-\s*\[\s\])\s+/.test(l) && todoParts(l).title.toLowerCase() === needle) {
          removed = true
          continue
        }
        next.push(l)
      }
      if (removed) {
        let n = 0
        const renumbered = next.map((l) => {
          const m = l.match(/^(\s*)\d+(\.\s+.+)$/)
          if (!m) return l
          n += 1
          return `${m[1]}${n}${m[2]}`
        })
        writeFileSync(todoFile, renumbered.join(eol))
      }
    }
  } catch {
    // best effort sync
  }
}

function defaultTasks() {
  return [
    { id: 't1', title: 'Sync live AI context & project memory', status: 'done', priority: 9, pinned: false, tag: 'Vault' },
    { id: 't2', title: 'Stream bioluminescent core at 60fps', status: 'active', priority: 10, pinned: false, tag: 'UI' },
    { id: 't3', title: 'Auto-prioritize next coding task', status: 'pending', priority: 8, pinned: false, tag: 'Mind' },
    { id: 't4', title: 'Run automated safety & unit tests', status: 'pending', priority: 7, pinned: false, tag: 'Tests' },
    { id: 't5', title: 'Push verified changes straight to main', status: 'pending', priority: 6, pinned: false, tag: 'Ship' },
  ]
}

function cleanTask(raw, idx = 0) {
  const title = String(raw?.title ?? '').trim().slice(0, 140)
  if (!title) return null
  const id = String(raw?.id ?? `t${Date.now().toString(36)}${idx}`).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || `t${idx}`
  const status = STATUSES.has(raw?.status) ? raw.status : 'pending'
  const priority = Math.max(1, Math.min(10, Math.round(Number(raw?.priority) || 5)))
  const tag = String(raw?.tag ?? '').trim().slice(0, 20)
  const desc = String(raw?.desc ?? '').trim().slice(0, 220)
  return { id, title, desc, status, priority, pinned: Boolean(raw?.pinned), sub: Boolean(raw?.sub), tag }
}

export function sortMindTasks(tasks) {
  const rank = { active: 0, pending: 1, done: 2 }
  return [...tasks].sort((a, b) => {
    if (rank[a.status] !== rank[b.status]) return rank[a.status] - rank[b.status]
    if (a.status === 'pending' && a.pinned !== b.pinned) return a.pinned ? -1 : 1
    if (a.priority !== b.priority) return b.priority - a.priority
    return a.id.localeCompare(b.id)
  })
}

export function createMind({ file = '', todoFile = '' } = {}) {
  const bootId = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
  const clients = new Set()
  let demoTimer = null
  let demoStep = 0

  let state = {
    bootId,
    phase: 'idle',
    headline: 'Listening',
    detail: '',
    demo: false,
    showTodo: false,
    focusedId: '',
    steps: [],
    canvas: null,
    tab: '',
    tasks: sortMindTasks(todoFile && existsSync(todoFile) ? parseTodoMe(readFileSync(todoFile, 'utf8')) : defaultTasks()),
    stats: { completedToday: 1, streak: 3, totalDone: 1, lastCompletedTitle: 'Sync live AI context & project memory' },
    celebrate: null,
    lastEvent: { type: 'init', id: '', at: Date.now() },
    updatedAt: Date.now(),
  }

  if (file && existsSync(file)) {
    try {
      const saved = JSON.parse(readFileSync(file, 'utf8'))
      if (saved && Array.isArray(saved.tasks)) {
        state = {
          ...state,
          phase: PHASES.has(saved.phase) ? saved.phase : 'idle',
          headline: String(saved.headline || state.headline).slice(0, 140),
          detail: String(saved.detail || state.detail).slice(0, 240),
          tasks: sortMindTasks(saved.tasks.map(cleanTask).filter(Boolean)),
          canvas: saved.canvas || null,
          stats: { ...state.stats, ...(saved.stats || {}) },
          demo: false,
          celebrate: null,
        }
      }
    } catch {
      // ignore damaged local state and keep defaults
    }
  }

  function persist() {
    if (!file) return
    try {
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(file, JSON.stringify({ ...state, demo: false }, null, 2) + '\n', { mode: 0o600 })
    } catch {
      // best effort
    }
  }

  function snapshot() {
    const total = state.tasks.length
    const done = state.tasks.filter((t) => t.status === 'done').length
    const percent = total ? Math.round((done / total) * 100) : 0
    return { ...state, bootId, progress: { done, total, percent } }
  }

  function broadcast() {
    state.updatedAt = Date.now()
    const payload = `data: ${JSON.stringify(snapshot())}\n\n`
    for (const res of clients) {
      try {
        res.write(payload)
      } catch {
        clients.delete(res)
      }
    }
  }

  function triggerCelebrate(title, subtitle) {
    const snap = snapshot()
    state.celebrate = {
      id: Date.now(),
      title: String(title || 'Milestone Complete!').slice(0, 90),
      subtitle: String(subtitle || `${snap.progress.done} of ${snap.progress.total} tasks finished`).slice(0, 140),
      percent: snap.progress.percent,
      at: Date.now(),
    }
  }

  function setState(patch = {}) {
    if (patch.phase && PHASES.has(patch.phase)) {
      state.phase = patch.phase
      if (patch.phase !== 'complete' && patch.celebrate !== true) state.celebrate = null
    }
    if (typeof patch.headline === 'string') state.headline = patch.headline.trim().slice(0, 140) || state.headline
    if (typeof patch.detail === 'string') state.detail = patch.detail.trim().slice(0, 240)
    if (typeof patch.showTodo === 'boolean') {
      state.showTodo = patch.showTodo
      if (!patch.showTodo) state.focusedId = ''
    }
    if (typeof patch.focusedId === 'string') state.focusedId = patch.focusedId.slice(0, 32)
    if (Array.isArray(patch.steps)) {
      state.steps = patch.steps
        .filter((s) => s && typeof s.text === 'string' && s.text.trim())
        .slice(0, 8)
        .map((s) => ({ text: s.text.trim().slice(0, 80), status: s.status === 'done' || s.status === 'running' ? s.status : 'pending' }))
    }
    if (Array.isArray(patch.tasks)) {
      const cleaned = patch.tasks.map(cleanTask).filter(Boolean).slice(0, 40)
      if (cleaned.length) state.tasks = sortMindTasks(cleaned)
    }
    if (typeof patch.tab === 'string') state.tab = patch.tab.slice(0, 40)
    if (patch.canvas === null) {
      state.canvas = null
    } else if (patch.canvas && typeof patch.canvas === 'object') {
      const cols = Array.isArray(patch.canvas.columns)
        ? patch.canvas.columns.slice(0, 3).map((c) => ({
            heading: String(c?.heading || '').trim().slice(0, 60),
            items: Array.isArray(c?.items) ? c.items.map((x) => String(x || '').trim().slice(0, 90)).filter(Boolean).slice(0, 6) : [],
          }))
        : []
      const train = Array.isArray(patch.canvas.train)
        ? patch.canvas.train.slice(0, 8).map((t) => ({
            text: String(t?.text || t || '').trim().slice(0, 90),
            status: t?.status === 'done' || t?.status === 'active' ? t.status : 'pending',
          })).filter((t) => t.text)
        : []
      state.canvas = {
        id: String(patch.canvas.id || Date.now().toString(36)),
        title: String(patch.canvas.title || '').trim().slice(0, 120),
        columns: cols,
        train,
        status: patch.canvas.status === 'done' ? 'done' : 'active',
        next: Array.isArray(patch.canvas.next) ? patch.canvas.next.map((x) => String(x || '').trim().slice(0, 90)).filter(Boolean).slice(0, 5) : [],
      }
    }
    if (patch.celebrate === true) triggerCelebrate(patch.celebrateTitle || 'Session Complete!', state.headline)
    if (patch.celebrate === false) state.celebrate = null
    persist()
    broadcast()
    return snapshot()
  }

  function mutateTask(op, payload = {}) {
    if (op === 'add') {
      const hasActive = state.tasks.some((x) => x.status === 'active')
      const t = cleanTask({ title: payload.title, priority: payload.priority ?? 7, tag: payload.tag || '', sub: Boolean(payload.sub), status: hasActive ? 'pending' : 'active' })
      if (!t) throw new Error('Task title is required.')
      state.tasks = sortMindTasks([...state.tasks, t])
      state.phase = 'melting'
      state.headline = t.title
      state.detail = ''
      state.celebrate = null
      state.lastEvent = { type: 'add', id: t.id, at: Date.now() }
      if (payload.syncTodo !== false) updateTodoFile(todoFile, 'add', t.title)
    } else if (op === 'pin') {
      state.tasks = sortMindTasks(state.tasks.map((t) => (t.id === payload.id ? { ...t, pinned: !t.pinned } : t)))
      state.lastEvent = { type: 'reorder', id: String(payload.id || ''), at: Date.now() }
    } else if (op === 'sub') {
      state.tasks = sortMindTasks(state.tasks.map((t) => (t.id === payload.id ? { ...t, sub: !t.sub } : t)))
      state.phase = 'melting'
      state.lastEvent = { type: 'sub', id: String(payload.id || ''), at: Date.now() }
    } else if (op === 'activate') {
      state.tasks = sortMindTasks(
        state.tasks.map((t) => {
          if (t.id === payload.id) return { ...t, status: 'active' }
          if (t.status === 'active') return { ...t, status: 'pending' }
          return t
        }),
      )
      const active = state.tasks.find((t) => t.status === 'active')
      if (active) {
        state.phase = 'coding'
        state.headline = active.title
        state.focusedId = active.id
      }
      state.lastEvent = { type: 'reorder', id: String(payload.id || ''), at: Date.now() }
    } else if (op === 'complete') {
      let finished = null
      state.tasks = state.tasks.map((t) => {
        if (t.id === payload.id || (!payload.id && t.status === 'active')) {
          finished = t
          return { ...t, status: 'done', pinned: false }
        }
        return t
      })
      if (finished) {
        state.stats.completedToday = (state.stats.completedToday || 0) + 1
        state.stats.totalDone = (state.stats.totalDone || 0) + 1
        state.stats.lastCompletedTitle = finished.title
        if (payload.syncTodo !== false) updateTodoFile(todoFile, 'complete', finished.title)
      }
      state.tasks = sortMindTasks(state.tasks)
      const next = state.tasks.find((t) => t.status === 'pending')
      if (next) {
        next.status = 'active'
        state.phase = 'coding'
        state.headline = next.title
      } else {
        state.phase = 'complete'
        state.headline = 'Complete'
        triggerCelebrate('Complete', `${state.stats.completedToday} done`)
      }
      state.lastEvent = { type: 'complete', id: finished?.id || '', at: Date.now() }
      state.tasks = sortMindTasks(state.tasks)
    } else if (op === 'reorder') {
      const targetId = payload.id || state.tasks.find((t) => t.status === 'pending')?.id
      if (targetId) {
        const boost = Math.max(1, Math.min(10, Number(payload.priority) || 10))
        state.tasks = sortMindTasks(state.tasks.map((t) => (t.id === targetId ? { ...t, priority: boost } : t)))
        state.phase = 'melting'
        state.lastEvent = { type: 'reorder', id: targetId, at: Date.now() }
      }
    } else if (op === 'delete') {
      const target = state.tasks.find((t) => t.id === payload.id)
      state.tasks = sortMindTasks(state.tasks.filter((t) => t.id !== payload.id))
      state.phase = 'melting'
      state.lastEvent = { type: 'delete', id: String(payload.id || ''), at: Date.now() }
      if (target && payload.syncTodo !== false) updateTodoFile(todoFile, 'delete', target.title)
    } else if (op === 'sync') {
      if (todoFile && existsSync(todoFile)) {
        const parsed = parseTodoMe(readFileSync(todoFile, 'utf8'))
        if (parsed.length) state.tasks = sortMindTasks(parsed)
      }
      state.celebrate = null
      state.phase = 'idle'
      state.lastEvent = { type: 'reorder', id: '', at: Date.now() }
    } else if (op === 'reset') {
      state.tasks = sortMindTasks(defaultTasks())
      state.phase = 'idle'
      state.headline = 'Listening'
      state.detail = ''
      state.celebrate = null
      state.lastEvent = { type: 'reset', id: '', at: Date.now() }
    } else {
      throw new Error('Unknown task action.')
    }
    persist()
    broadcast()
    return snapshot()
  }

  function stopDemo() {
    if (demoTimer) {
      clearInterval(demoTimer)
      demoTimer = null
    }
    if (state.demo) {
      state.demo = false
      broadcast()
    }
  }

  function toggleDemo(forceOn) {
    const want = typeof forceOn === 'boolean' ? forceOn : !state.demo
    if (!want) {
      stopDemo()
      return snapshot()
    }
    stopDemo()
    state.demo = true
    state.celebrate = null
    state.tasks = sortMindTasks([
      { id: 'd1', title: 'Live SSE core', status: 'active', priority: 10, pinned: false, sub: false, tag: '' },
      { id: 'd2', title: 'Melting plasma', status: 'pending', priority: 7, pinned: false, sub: false, tag: '' },
      { id: 'd3', title: 'Edge compression', status: 'pending', priority: 6, pinned: false, sub: false, tag: '' },
      { id: 'd4', title: 'Temp scratch', status: 'pending', priority: 4, pinned: false, sub: false, tag: '' },
    ])
    demoStep = 0
    const script = [
      () => setState({ phase: 'thinking', headline: 'Thinking...' }),
      () => mutateTask('add', { title: 'Fluid micro-physics', priority: 8, syncTodo: false }),
      () => mutateTask('sub', { id: 'd3', syncTodo: false }),
      () => mutateTask('reorder', { id: 'd2', priority: 9, syncTodo: false }),
      () => setState({ phase: 'coding', headline: 'Coding...' }),
      () => mutateTask('delete', { id: 'd4', syncTodo: false }),
      () => mutateTask('complete', { id: 'd1', syncTodo: false }),
      () => setState({ phase: 'testing', headline: 'Testing...' }),
      () => mutateTask('complete', { id: 'd2', syncTodo: false }),
      () => mutateTask('complete', { syncTodo: false }),
      () => mutateTask('complete', { syncTodo: false }),
    ]
    script[0]()
    demoStep = 1
    demoTimer = setInterval(() => {
      if (!state.demo) return stopDemo()
      if (demoStep < script.length) {
        script[demoStep]()
        demoStep += 1
      } else {
        stopDemo()
      }
    }, 1850)
    demoTimer.unref?.()
    broadcast()
    return snapshot()
  }

  const keepalives = new Set()

  function subscribe(res) {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store',
      Connection: 'keep-alive',
      'X-Content-Type-Options': 'nosniff',
    })
    res.write(`data: ${JSON.stringify(snapshot())}\n\n`)
    clients.add(res)
    const keep = setInterval(() => {
      try {
        res.write(': ping\n\n')
      } catch {
        clearInterval(keep)
        keepalives.delete(keep)
        clients.delete(res)
      }
    }, 25000)
    keep.unref?.()
    keepalives.add(keep)
    res.on('close', () => {
      clearInterval(keep)
      keepalives.delete(keep)
      clients.delete(res)
    })
  }

  function close() {
    stopDemo()
    for (const k of keepalives) clearInterval(k)
    keepalives.clear()
    for (const res of clients) {
      try {
        res.end()
      } catch {}
    }
    clients.clear()
  }

  return { snapshot, setState, mutateTask, toggleDemo, triggerCelebrate: (t, s) => { triggerCelebrate(t, s); broadcast(); return snapshot() }, subscribe, close }
}
