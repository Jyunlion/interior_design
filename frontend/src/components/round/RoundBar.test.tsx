import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Link, MemoryRouter, Outlet, Route, Routes, useLocation, useParams } from 'react-router'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { request } from '../../api/request.ts'
import type { Case, Todo } from '../../api/types.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { useFreshPage } from '../../lib/freshPage.ts'
import { homeTasks } from '../../lib/homeTasks.ts'
import { beginRound, endRound, useTaskRound } from '../../lib/taskRound.ts'
import { heldServer } from '../../test/heldServer.ts'
import RoundBar from './RoundBar.tsx'

const today = todayInTaipei()
const cases = [1, 2, 3].map((id) => ({ id, name: `${'林陳王'[id - 1]}宅`, warranty: null, summary: {} }) as unknown as Case)
const dueTodo = (id: number) => ({ id, caseId: id, caseName: cases[id - 1].name, title: `第${id}件`, dueOn: today }) as Todo
let open: Todo[]

function serve() {
  return heldServer({
    'GET /cases': { body: cases },
    'GET /todos/due': () => ({ body: open }),
    'GET /leads': { body: { leads: [] } },
    'GET /overpayments': { body: { items: [] } },
    'GET /crew-week': { body: { people: [] } },
    'GET /': { body: [] },
    'PUT /todos': { body: {} },
  })
}

function CasePage() {
  const { caseId } = useParams()
  const [openedFor] = useState(caseId)
  return (
    <p>
      案件 {caseId}，開啟時是 {openedFor}
    </p>
  )
}

function Shell() {
  const round = useTaskRound()
  const { pathname } = useLocation()
  const page = useFreshPage()
  return (
    <>
      {round && pathname !== '/' && <RoundBar round={round} />}
      <Outlet key={page} />
    </>
  )
}

function start({ tasks = homeTasks({ cases, todos: open }, today), openedKey = 'todo-1' } = {}) {
  beginRound({ cases, tasks, openedKey })
  render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route element={<Shell />}>
          <Route path="/" element={<Link to="/cases/1">開始</Link>} />
          <Route path="/cases/:caseId" element={<CasePage />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  )
  fireEvent.click(screen.getByRole('link', { name: '開始' }))
}

async function handle(id: number) {
  open = open.filter((todo) => todo.id !== id)
  await act(() => request('PUT', `/todos/${id}`, {}))
}

describe('RoundBar', () => {
  beforeEach(() => {
    vi.stubGlobal('scrollTo', vi.fn())
    open = [1, 2, 3].map(dueTodo)
  })

  afterEach(() => {
    act(endRound)
    vi.unstubAllGlobals()
  })

  it('skips to the next case on a fresh page and keeps the skipped one for the closing line', async () => {
    serve()
    start()
    expect(screen.getByText('還有 3 件・下一件：陳宅')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /下一件：陳宅.*第2件.*先跳過/ }))
    expect(await screen.findByText('案件 2，開啟時是 2')).toBeInTheDocument()
    expect(screen.getByText('還有 2 件・下一件：王宅')).toBeInTheDocument()

    await handle(2)
    const next = await screen.findByRole('button', { name: /王宅.*第3件.*下一件/ }, { timeout: 3000 })
    fireEvent.click(next)
    expect(await screen.findByText('最後一件了')).toBeInTheDocument()

    await handle(3)
    expect(await screen.findByText('跳過的 1 件還在首頁', {}, { timeout: 3000 })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /回首頁/ }))
    expect(await screen.findByRole('link', { name: '開始' })).toBeInTheDocument()
  })

  it('counts one less as soon as this one is handled', async () => {
    const server = serve()
    start()
    await waitFor(() => expect(server.sent('GET', '/todos/due')).toHaveLength(1), { timeout: 3000 })
    await handle(1)
    expect(await screen.findByText('✓ 好了，還有 2 件・陳宅', {}, { timeout: 800 })).toBeInTheDocument()
  })

  it('reads the list again once after a burst of saves, without waiting for the first', async () => {
    const server = serve()
    start()
    await waitFor(() => expect(server.sent('GET', '/todos/due')).toHaveLength(1), { timeout: 3000 })
    await handle(1)
    await handle(2)
    await handle(3)
    expect(await screen.findByText('✓ 今天要做的事都做完了', {}, { timeout: 3000 })).toBeInTheDocument()
    expect(server.sent('GET', '/todos/due')).toHaveLength(3)
  })

  it('goes from one place of a page to the next without a jump to the top', async () => {
    serve()
    const page = (id: number) => ({ key: `row-${id}`, name: `第${id}件`, title: `第${id}件`, detail: '', to: `/cases/1#place-${id}`, count: 1 })
    const tasks = [1, 2].map((id) => ({ task: { key: `row-${id}`, label: '', detail: '' }, group: 'todos', place: 'now', unit: '案', items: [page(id)] })) as unknown as ReturnType<typeof homeTasks>
    const place = document.createElement('div')
    place.id = 'place-2'
    document.body.append(place)
    const moved = vi.fn()
    window.addEventListener('hashchange', moved)
    start({ tasks, openedKey: 'row-1' })
    vi.mocked(window.scrollTo).mockClear()
    fireEvent.click(screen.getByRole('button', { name: /第2件.*先跳過/ }))
    await waitFor(() => expect(moved).toHaveBeenCalled())
    expect(window.scrollTo).not.toHaveBeenCalled()
    place.remove()
    window.removeEventListener('hashchange', moved)
  })

  it('leaves out what was handled meanwhile, and stops when asked', async () => {
    serve()
    start()
    await handle(2)
    expect(await screen.findByText('還有 2 件・下一件：王宅', {}, { timeout: 3000 })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '先到這裡' }))
    expect(screen.queryByRole('complementary', { name: '今天要做的事' })).not.toBeInTheDocument()
    expect(screen.getByText('案件 1，開啟時是 1')).toBeInTheDocument()
  })

  it('fills in what home had not loaded yet when the first task was opened', async () => {
    serve()
    const everything = open
    open = everything.slice(0, 1)
    start()
    expect(screen.getByText('最後一件了')).toBeInTheDocument()
    open = everything
    expect(await screen.findByText('還有 3 件・下一件：陳宅', {}, { timeout: 3000 })).toBeInTheDocument()
  })

  it('does not call anything done when the list cannot be loaded again', async () => {
    const server = serve()
    start()
    await waitFor(() => expect(server.sent('GET', '/todos/due')).toHaveLength(1), { timeout: 3000 })
    server.fail('GET /todos/due')
    await handle(1)
    await waitFor(() => expect(server.sent('GET', '/todos/due')).toHaveLength(2), { timeout: 3000 })
    expect(screen.getByRole('button', { name: /先跳過/ })).toBeInTheDocument()
  })
})
