// Living Bioluminescent AI Mind — real-time SSE state engine for Vibe Hub (/mind).
// 80% controlled by Antigravity / scripts via POST /api/mind/*, 20% user controls (pin, quick-add, celebrate, demo).
// Persists locally in ~/.vibehub/mind.json (never in GitHub).

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

const PHASES = new Set(['idle', 'thinking', 'coding', 'testing', 'melting', 'complete'])
const STATUSES = new Set(['pending', 'active', 'done'])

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
  return { id, title, status, priority, pinned: Boolean(raw?.pinned), tag }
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

export function createMind({ file = '' } = {}) {
  const clients = new Set()
  let demoTimer = null
  let demoStep = 0

  let state = {
    phase: 'idle',
    headline: 'Standing by for Antigravity',
    detail: 'Ready to stream live coding steps, auto-reorder tasks, and celebrate wins.',
    demo: false,
    tasks: sortMindTasks(defaultTasks()),
    stats: { completedToday: 1, streak: 3, totalDone: 1, lastCompletedTitle: 'Sync live AI context & project memory' },
    celebrate: null,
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
    return { ...state, progress: { done, total, percent } }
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
    if (patch.phase && PHASES.has(patch.phase)) state.phase = patch.phase
    if (typeof patch.headline === 'string') state.headline = patch.headline.trim().slice(0, 140) || state.headline
    if (typeof patch.detail === 'string') state.detail = patch.detail.trim().slice(0, 240)
    if (Array.isArray(patch.tasks)) {
      const cleaned = patch.tasks.map(cleanTask).filter(Boolean).slice(0, 40)
      if (cleaned.length) state.tasks = sortMindTasks(cleaned)
    }
    if (patch.celebrate === true) triggerCelebrate(patch.celebrateTitle || 'Session Complete!', state.headline)
    if (patch.celebrate === false) state.celebrate = null
    persist()
    broadcast()
    return snapshot()
  }

  function mutateTask(op, payload = {}) {
    if (op === 'add') {
      const t = cleanTask({ title: payload.title, priority: payload.priority ?? 7, tag: payload.tag || 'Task', status: 'pending' })
      if (!t) throw new Error('Task title is required.')
      state.tasks = sortMindTasks([...state.tasks, t])
      state.phase = 'melting'
      state.headline = 'Re-evaluating queue...'
      state.detail = `Added "${t.title}" and rebalanced priorities.`
    } else if (op === 'pin') {
      state.tasks = sortMindTasks(state.tasks.map((t) => (t.id === payload.id ? { ...t, pinned: !t.pinned } : t)))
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
        state.detail = 'Antigravity focused on this task.'
      }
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
      }
      // Auto-promote the highest-priority pending task to active
      state.tasks = sortMindTasks(state.tasks)
      const next = state.tasks.find((t) => t.status === 'pending')
      if (next) {
        next.status = 'active'
        state.phase = 'melting'
        state.headline = `Completed: ${finished?.title || 'Task'}`
        state.detail = `Auto-promoting next priority -> ${next.title}`
      } else {
        state.phase = 'complete'
        state.headline = 'All tasks complete!'
        state.detail = 'Every task in this session is verified and finished.'
        triggerCelebrate('All Tasks Complete!', `${state.stats.completedToday} completed today · Streak ${state.stats.streak}`)
      }
      state.tasks = sortMindTasks(state.tasks)
    } else if (op === 'reorder') {
      // Autonomous priority shift (boosts a pending task or accepts explicit priority)
      const targetId = payload.id || state.tasks.find((t) => t.status === 'pending')?.id
      if (targetId) {
        const boost = Math.max(1, Math.min(10, Number(payload.priority) || 10))
        state.tasks = sortMindTasks(state.tasks.map((t) => (t.id === targetId ? { ...t, priority: boost } : t)))
        const moved = state.tasks.find((t) => t.id === targetId)
        state.phase = 'melting'
        state.headline = 'Autonomous queue reorder'
        state.detail = moved ? `Prioritized "${moved.title}" next.` : 'Rebalanced task queue.'
      }
    } else if (op === 'delete') {
      state.tasks = sortMindTasks(state.tasks.filter((t) => t.id !== payload.id))
    } else if (op === 'reset') {
      state.tasks = sortMindTasks(defaultTasks())
      state.phase = 'idle'
      state.headline = 'Standing by for Antigravity'
      state.detail = 'Queue reset and ready.'
      state.celebrate = null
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
      { id: 'd1', title: 'Map architecture & live SSE stream', status: 'active', priority: 10, pinned: false, tag: 'Core' },
      { id: 'd2', title: 'Morph bioluminescent gooey shaders', status: 'pending', priority: 7, pinned: false, tag: 'Visuals' },
      { id: 'd3', title: 'Wire FLIP self-reordering physics', status: 'pending', priority: 6, pinned: false, tag: 'Motion' },
      { id: 'd4', title: 'Verify CSP & zero-leak safety tests', status: 'pending', priority: 5, pinned: false, tag: 'Safety' },
    ])
    demoStep = 0
    const script = [
      () => setState({ phase: 'thinking', headline: 'Scanning workspace & dependencies...', detail: 'Planning minimal zero-dependency real-time stream.' }),
      () => setState({ phase: 'coding', headline: 'Writing live SSE broadcaster', detail: 'Streaming state deltas in < 50 ms over Tailscale.' }),
      () => mutateTask('reorder', { id: 'd4', priority: 9 }),
      () => setState({ phase: 'testing', headline: 'Running unit & CSP checks...', detail: 'Checking strict policy and zero personal data.' }),
      () => mutateTask('complete', { id: 'd1' }),
      () => setState({ phase: 'coding', headline: 'Verifying safety & CSP tests', detail: 'All assertions green.' }),
      () => mutateTask('complete', { id: 'd4' }),
      () => setState({ phase: 'melting', headline: 'Reshaping bioluminescent plasma core', detail: 'Tuning 60fps metaball viscosity & glow.' }),
      () => mutateTask('complete', { id: 'd2' }),
      () => setState({ phase: 'testing', headline: 'Final FLIP glide check...', detail: 'Confirming smooth 60fps card swaps on phone.' }),
      () => mutateTask('complete', { id: 'd3' }),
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
    }, 2200)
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
