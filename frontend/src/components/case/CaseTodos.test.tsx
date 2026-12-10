import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Todo } from '../../api/types.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { addDays } from '../../lib/schedule.ts'
import CaseTodos from './CaseTodos.tsx'

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

describe('CaseTodos', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('adds a todo due tomorrow and checks one off', async () => {
    const today = todayInTaipei()
    const base = { caseId: 3, caseName: '王宅', createdAt: '' }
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
    expect(requests.find((r) => r.method === 'POST')?.body).toEqual({ title: '問業主磁磚顏色', dueOn: addDays(today, 1) })
    expect(within(section).getByText('明天')).toBeTruthy()

    fireEvent.click(within(section).getByRole('checkbox', { name: '叫冷氣行報價' }))
    await vi.waitFor(() => expect(within(section).queryByText('叫冷氣行報價')).toBeNull())
    fireEvent.click(within(section).getByRole('button', { name: '顯示已完成（2）' }))
    expect(within(section).getByText('送圖面')).toBeTruthy()
  })

  it('adds a standard checklist without duplicating existing todos', async () => {
    const created: string[] = []
    let todos: Todo[] = [{ id: 1, caseId: 3, caseName: '王宅', createdAt: '', title: '約業主驗收', dueOn: '', doneAt: null }]
    vi.stubGlobal(
      'fetch',
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'POST') {
          const body = JSON.parse(String(init.body))
          created.push(body.title)
          const todo = { ...todos[0], ...body, id: todos.length + 1 }
          todos = [...todos, todo]
          return Promise.resolve(jsonResponse(todo, 201))
        }
        return Promise.resolve(jsonResponse(todos))
      }),
    )
    render(<CaseTodos caseId={3} />)
    const section = await screen.findByRole('region', { name: '待辦' })
    await within(section).findByText('約業主驗收')
    fireEvent.click(within(section).getByRole('button', { name: '＋ 新增待辦' }))
    fireEvent.click(within(section).getByRole('button', { name: '＋ 完工前（5 項）' }))
    await vi.waitFor(() => expect(created).toHaveLength(4))
    expect(created).not.toContain('約業主驗收')
    expect(await within(section).findByText('申請退還管委會裝修保證金')).toBeTruthy()
  })
})
