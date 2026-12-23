import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Todo } from '../../api/types.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { addDays } from '../../lib/schedule.ts'
import CaseTodos from './CaseTodos.tsx'
import { settleEffects } from '../../test/settle.ts'

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

describe('CaseTodos', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('adds a todo due tomorrow and checks one off', async () => {
    const today = todayInTaipei()
    const base = { caseId: 3, caseName: '王宅', createdAt: '', forClient: false, clientDoneBy: '', clientReply: '', clientPhotoIds: [], designerAckAt: null, designerAckNote: '' }
    let todos: Todo[] = [
      { ...base, id: 1, title: '叫冷氣行報價', dueOn: addDays(today, -2), doneAt: null },
      { ...base, id: 2, title: '送圖面', dueOn: '', doneAt: '2026-12-01T00:00:00Z' },
    ]
    const requests: { method: string; url: string; body?: unknown }[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const method = init?.method ?? 'GET'
        const url = String(input)
        requests.push({ method, url, body: init?.body ? JSON.parse(String(init.body)) : undefined })
        if (method === 'POST' && url.endsWith('/todos')) {
          const body = JSON.parse(String(init?.body))
          const created = { ...base, ...body, id: 3, doneAt: null }
          todos = [...todos, created]
          return Promise.resolve(jsonResponse(created, 201))
        }
        if (method === 'POST' && url.endsWith('/done')) {
          todos = todos.map((todo) => (todo.id === 1 ? { ...todo, doneAt: '2026-12-10T00:00:00Z' } : todo))
          return Promise.resolve(jsonResponse(todos[0]))
        }
        return Promise.resolve(jsonResponse(todos))
      }),
    )
    render(<CaseTodos caseId={3} />)

    const section = await screen.findByRole('region', { name: '待辦' })
    expect(await within(section).findByText('逾期 2 天')).toBeTruthy()
    expect(within(section).queryByText('送圖面')).toBeNull()

    fireEvent.click(within(section).getByRole('button', { name: '＋ 新增待辦' }))
    fireEvent.change(within(section).getByLabelText('新增待辦'), { target: { value: '問業主磁磚顏色' } })
    fireEvent.click(within(section).getByRole('button', { name: '明天' }))
    fireEvent.click(within(section).getByRole('button', { name: '加入待辦' }))
    expect(await within(section).findByText('問業主磁磚顏色')).toBeTruthy()
    expect(requests.find((r) => r.method === 'POST')?.body).toEqual({ title: '問業主磁磚顏色', dueOn: addDays(today, 1), forClient: false })
    expect(within(section).getByText('明天')).toBeTruthy()

    fireEvent.click(within(section).getByRole('checkbox', { name: '叫冷氣行報價' }))
    await vi.waitFor(() => expect(within(section).queryByText('叫冷氣行報價')).toBeNull())
    fireEvent.click(within(section).getByRole('button', { name: '顯示已完成（2）' }))
    expect(within(section).getByText('送圖面')).toBeTruthy()
  })

  it('applies a template to the client and reports skipped items', async () => {
    const base = { caseId: 3, caseName: '王宅', createdAt: '', dueOn: '', doneAt: null, forClient: false, clientDoneBy: '', clientReply: '', clientPhotoIds: [], designerAckAt: null, designerAckNote: '' }
    let todos: Todo[] = [{ ...base, id: 1, title: '安排搬家日期' }]
    const bulkBodies: unknown[] = []
    const changed = vi.fn()
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (url.endsWith('/todo-templates')) {
          return Promise.resolve(jsonResponse([{ name: '交屋前', forClient: true, items: [{ title: '安排搬家日期', anchor: 'finish', daysBefore: 14 }, { title: '準備窗簾量尺', anchor: '', daysBefore: 0 }] }]))
        }
        if (init?.method === 'POST' && url.endsWith('/todos/bulk')) {
          bulkBodies.push(JSON.parse(String(init.body)))
          const added = { ...base, id: 2, title: '準備窗簾量尺', forClient: true }
          todos = [...todos, added]
          return Promise.resolve(jsonResponse({ added: [added], skipped: 1 }, 201))
        }
        return Promise.resolve(jsonResponse(todos))
      }),
    )
    render(
      <MemoryRouter>
        <CaseTodos caseId={3} startOn="2027-01-05" finishOn="2027-03-31" onChanged={changed} />
      </MemoryRouter>,
    )
    const section = await screen.findByRole('region', { name: '待辦' })
    await within(section).findByText('安排搬家日期')
    fireEvent.click(within(section).getByRole('button', { name: '套用範本' }))
    const sheet = await screen.findByRole('dialog', { name: '套用範本' })
    expect(await within(sheet).findByText('（已在待辦，會略過）')).toBeTruthy()
    expect(within(sheet).getByText('到期 2027/3/17（完工前 14 天）')).toBeTruthy()
    fireEvent.click(within(sheet).getByRole('button', { name: '加入 2 項' }))

    expect(await within(section).findByText('已加入 1 項，1 項已有相同的未完成待辦，已略過')).toBeTruthy()
    expect(bulkBodies).toEqual([{ titles: ['安排搬家日期', '準備窗簾量尺'], dueOn: '', dueDates: ['2027-03-17', ''], forClient: true }])
    expect(await within(section).findByText('準備窗簾量尺')).toBeTruthy()
    expect(screen.queryByRole('dialog', { name: '套用範本' })).toBeNull()
    expect(changed).toHaveBeenCalled()
  })

  it('offers adding todos only after the existing ones have loaded so a checklist never duplicates them', async () => {
    let answerList: (() => void) | undefined
    const todos: Todo[] = [{ id: 1, caseId: 3, caseName: '王宅', createdAt: '', title: '約業主驗收', dueOn: '', doneAt: null, forClient: false, clientDoneBy: '', clientReply: '', clientPhotoIds: [], designerAckAt: null, designerAckNote: '' }]
    vi.stubGlobal(
      'fetch',
      vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            answerList = () => resolve(jsonResponse(todos))
          }),
      ),
    )
    render(<CaseTodos caseId={3} />)
    const section = screen.getByRole('region', { name: '待辦' })
    expect(within(section).queryByRole('button', { name: '＋ 新增待辦' })).toBeNull()

    await act(async () => answerList?.())
    expect(await within(section).findByText('約業主驗收')).toBeTruthy()
    expect(within(section).getByRole('button', { name: '＋ 新增待辦' })).toBeTruthy()
  })

  it('ignores a reload that answers after a newer one when checking todos off quickly', async () => {
    const base = { caseId: 3, caseName: '王宅', createdAt: '', dueOn: '', forClient: false, clientDoneBy: '', clientReply: '', clientPhotoIds: [], designerAckAt: null, designerAckNote: '' }
    let todos: Todo[] = [
      { ...base, id: 1, title: '送圖面', doneAt: null },
      { ...base, id: 2, title: '叫料', doneAt: null },
    ]
    const reloads: (() => void)[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (init?.method === 'POST') {
          const id = Number(url.split('/')[3])
          todos = todos.map((todo) => (todo.id === id ? { ...todo, doneAt: '2026-12-13T00:00:00Z' } : todo))
          return Promise.resolve(jsonResponse(todos.find((todo) => todo.id === id)))
        }
        const snapshot = todos
        if (reloads.length === 0 && snapshot.every((todo) => !todo.doneAt)) {
          return Promise.resolve(jsonResponse(snapshot))
        }
        return new Promise<Response>((resolve) => {
          reloads.push(() => resolve(jsonResponse(snapshot)))
        })
      }),
    )
    render(<CaseTodos caseId={3} />)
    const section = await screen.findByRole('region', { name: '待辦' })
    await within(section).findByText('叫料')

    fireEvent.click(within(section).getByRole('checkbox', { name: '送圖面' }))
    await vi.waitFor(() => expect(reloads).toHaveLength(1))
    fireEvent.click(within(section).getByRole('checkbox', { name: '叫料' }))
    await vi.waitFor(() => expect(reloads).toHaveLength(2))

    await act(async () => reloads[1]())
    await waitFor(() => expect(within(section).queryByText('叫料')).toBeNull())
    await act(async () => reloads[0]())
    await settleEffects()
    expect(within(section).queryByText('送圖面')).toBeNull()
    expect(within(section).queryByText('叫料')).toBeNull()
  })

  it('assigns a todo to the client and shows when the client finished it', async () => {
    const base = { caseId: 3, caseName: '王宅', createdAt: '', dueOn: '', forClient: true, clientDoneBy: '', clientReply: '', clientPhotoIds: [], designerAckAt: null, designerAckNote: '' }
    let todos: Todo[] = [
      { ...base, id: 1, title: '請挑選浴室磁磚花色', doneAt: '2026-12-14T02:00:00Z', clientDoneBy: '王太太', clientReply: '選 B 款', clientPhotoIds: [12] },
      { ...base, id: 2, title: '確認冷氣位置', doneAt: null },
      { ...base, id: 3, title: '叫料', doneAt: null, forClient: false },
    ]
    const posts: { url: string; method: string; body?: unknown }[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const method = init?.method ?? 'GET'
        const url = String(input)
        if (method !== 'GET') {
          const body = init?.body ? JSON.parse(String(init.body)) : undefined
          posts.push({ url, method, body })
          if (method === 'POST' && url.endsWith('/todos')) {
            const created = { ...base, ...body, id: 4, doneAt: null }
            todos = [...todos, created]
            return Promise.resolve(jsonResponse(created, 201))
          }
          if (method === 'PUT') {
            todos = todos.map((todo) => (todo.id === 3 ? { ...todo, ...body } : todo))
          }
          if (url.endsWith('/1/reopen')) {
            todos = todos.map((todo) => (todo.id === 1 ? { ...todo, doneAt: null, clientDoneBy: '', clientReply: '', clientPhotoIds: [], designerAckAt: null, designerAckNote: '' } : todo))
          }
          return Promise.resolve(jsonResponse(todos[0]))
        }
        return Promise.resolve(jsonResponse(todos))
      }),
    )
    render(<CaseTodos caseId={3} />)
    const section = await screen.findByRole('region', { name: '待辦' })
    await within(section).findByText('確認冷氣位置')
    expect(within(section).getByText('給業主・進度連結「待您處理」')).toBeTruthy()

    fireEvent.click(within(section).getByRole('button', { name: '給業主：叫料' }))
    await vi.waitFor(() => expect(posts[0]).toEqual({ url: '/api/todos/3', method: 'PUT', body: { title: '叫料', dueOn: '', forClient: true } }))

    fireEvent.click(within(section).getByRole('button', { name: '顯示已完成（1）' }))
    expect(within(section).getByText('業主已完成 12/14（王太太）')).toBeTruthy()
    expect(within(section).getByText('「選 B 款」')).toBeTruthy()
    expect(within(section).getByAltText('業主附的照片 1：請挑選浴室磁磚花色').closest('a')).toHaveAttribute('href', '/api/photos/12')
    fireEvent.click(within(section).getByRole('checkbox', { name: /請挑選浴室磁磚花色/ }))
    await vi.waitFor(() => expect(posts.some((p) => p.url === '/api/todos/1/reopen')).toBe(true))
    await vi.waitFor(() => expect(within(section).queryByText('業主已完成 12/14（王太太）')).toBeNull())

    fireEvent.click(within(section).getByRole('button', { name: '＋ 新增待辦' }))
    fireEvent.change(within(section).getByLabelText('新增待辦'), { target: { value: '請確認櫃體顏色' } })
    fireEvent.click(within(section).getByRole('checkbox', { name: /給業主：顯示在進度連結/ }))
    expect(within(section).getByText(/業主看得到標題和到期日/)).toBeTruthy()
    fireEvent.click(within(section).getByRole('button', { name: '加入待辦' }))
    await vi.waitFor(() => expect(posts.at(-1)?.body).toEqual({ title: '請確認櫃體顏色', dueOn: '', forClient: true }))
  })

  it('acknowledges a todo the client finished with an optional note', async () => {
    const base = { caseId: 3, caseName: '王宅', createdAt: '', dueOn: '', forClient: true, clientReply: '', clientPhotoIds: [], designerAckAt: null, designerAckNote: '' }
    let todos: Todo[] = [
      { ...base, id: 1, title: '請挑選浴室磁磚花色', doneAt: '2026-12-14T02:00:00Z', clientDoneBy: '王太太' },
      { ...base, id: 2, title: '確認冷氣位置', doneAt: null, clientDoneBy: '' },
    ]
    const posts: { url: string; body?: unknown }[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (init?.method === 'POST') {
          const body = JSON.parse(String(init.body))
          posts.push({ url, body })
          todos = todos.map((todo) => (todo.id === 1 ? { ...todo, designerAckAt: '2026-12-15T03:00:00Z', designerAckNote: body.note } : todo))
          return Promise.resolve(jsonResponse(todos[0]))
        }
        return Promise.resolve(jsonResponse(todos))
      }),
    )
    render(<CaseTodos caseId={3} />)
    const section = await screen.findByRole('region', { name: '待辦' })
    await within(section).findByText('確認冷氣位置')
    expect(within(section).queryByRole('button', { name: /收到/ })).toBeNull()
    fireEvent.click(within(section).getByRole('button', { name: '顯示已完成（1）' }))

    fireEvent.click(within(section).getByRole('button', { name: '收到：請挑選浴室磁磚花色' }))
    const note = within(section).getByLabelText('給業主的一句話（選填）：請挑選浴室磁磚花色')
    expect(note).toHaveAttribute('maxLength', '100')
    fireEvent.change(note, { target: { value: ' B 款下週叫貨 ' } })
    fireEvent.click(within(section).getByRole('button', { name: '送出收到' }))
    expect(await within(section).findByText('已回覆收到 12/15：B 款下週叫貨')).toBeTruthy()
    expect(posts).toEqual([{ url: '/api/todos/1/ack', body: { note: 'B 款下週叫貨' } }])
    expect(within(section).queryByRole('button', { name: /^收到/ })).toBeNull()
  })
})
