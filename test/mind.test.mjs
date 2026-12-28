import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createMind, sortMindTasks } from '../src/mind.mjs'

test('sortMindTasks orders active first, then pinned, then priority, then done', () => {
  const sorted = sortMindTasks([
    { id: 'a', title: 'Done', status: 'done', priority: 10, pinned: false },
    { id: 'b', title: 'Low', status: 'pending', priority: 3, pinned: false },
    { id: 'c', title: 'Pinned', status: 'pending', priority: 2, pinned: true },
    { id: 'd', title: 'High', status: 'pending', priority: 9, pinned: false },
    { id: 'e', title: 'Active', status: 'active', priority: 1, pinned: false },
  ])
  assert.deepEqual(
    sorted.map((t) => t.id),
    ['e', 'c', 'd', 'b', 'a'],
  )
})

test('createMind broadcasts split-second SSE updates, auto-promotes next task, and celebrates completion', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mind-'))
  const mind = createMind({ file: join(dir, 'mind.json') })
  const events = []
  const fakeRes = {
    writeHead() {},
    write(chunk) {
      if (chunk.startsWith('data: ')) events.push(JSON.parse(chunk.slice(6)))
    },
    on() {},
    end() {},
  }
  mind.subscribe(fakeRes)
  assert.equal(events.length, 1)

  mind.setState({
    phase: 'coding',
    headline: 'Building live mind',
    tasks: [
      { id: 'x1', title: 'Step one', status: 'active', priority: 10 },
      { id: 'x2', title: 'Step two', status: 'pending', priority: 5 },
    ],
  })
  assert.equal(events.at(-1).phase, 'coding')
  assert.equal(events.at(-1).progress.percent, 0)

  // Completing x1 auto-promotes x2 to active
  mind.mutateTask('complete', { id: 'x1' })
  assert.equal(events.at(-1).tasks.find((t) => t.id === 'x2')?.status, 'active')
  assert.equal(events.at(-1).progress.percent, 50)

  // Completing the last task triggers the Congratulation Complete Profile
  mind.mutateTask('complete', { id: 'x2' })
  assert.equal(events.at(-1).phase, 'complete')
  assert.equal(events.at(-1).progress.percent, 100)
  assert.ok(events.at(-1).celebrate?.title)

  mind.close()
})
