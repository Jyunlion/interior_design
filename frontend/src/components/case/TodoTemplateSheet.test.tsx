import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { TodoTemplate } from '../../api/types.ts'
import TodoTemplateSheet from './TodoTemplateSheet.tsx'

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const none = { anchor: '', daysBefore: 0 } as const

const templates: TodoTemplate[] = [
  {
    name: '開工前準備',
    forClient: true,
    items: [
      { title: '向管委會申請裝修並繳保證金', anchor: 'start', daysBefore: 7 },
      { title: '清空施工區域物品', anchor: 'start', daysBefore: 1 },
      { title: '交付鑰匙或門禁卡', ...none },
    ],
  },
  {
    name: '完工收尾',
    forClient: false,
    items: [
      { title: '安排細部清潔', anchor: 'finish', daysBefore: 3 },
      { title: '約業主驗收', ...none },
    ],
  },
]

function renderSheet(onAdded = vi.fn(), dates = { startOn: '', finishOn: '' }) {
  render(
    <MemoryRouter>
      <TodoTemplateSheet caseId={7} startOn={dates.startOn} finishOn={dates.finishOn} todos={[]} onAdded={onAdded} onClose={vi.fn()} />
    </MemoryRouter>,
  )
  return onAdded
}

function stubBulk(bodies: unknown[]) {
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'POST') {
        bodies.push({ url: String(input), body: JSON.parse(String(init.body)) })
        return Promise.resolve(jsonResponse({ added: [], skipped: 0 }, 201))
      }
      return Promise.resolve(jsonResponse(templates))
    }),
  )
}

describe('TodoTemplateSheet', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('checks every item, lets the designer uncheck, pick an assignee and a due date, and adds them in one request', async () => {
    const bodies: unknown[] = []
    stubBulk(bodies)
    const onAdded = renderSheet(vi.fn(), { startOn: '2027-01-05', finishOn: '' })

    const keys = await screen.findByRole('checkbox', { name: '交付鑰匙或門禁卡' })
    expect(keys).toBeChecked()
    expect(screen.getByRole('button', { name: '業主' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText(/業主會在進度連結看到這些項目/)).toBeInTheDocument()

    fireEvent.click(keys)
    fireEvent.click(screen.getByRole('button', { name: '自己' }))
    fireEvent.change(screen.getByLabelText('統一到期日（選填，會取代上面算出的日期）'), { target: { value: '2026-12-28' } })
    fireEvent.click(screen.getByRole('button', { name: '加入 2 項' }))

    await vi.waitFor(() => expect(onAdded).toHaveBeenCalledWith({ added: [], skipped: 0 }))
    expect(bodies).toEqual([
      { url: '/api/cases/7/todos/bulk', body: { titles: ['向管委會申請裝修並繳保證金', '清空施工區域物品'], dueOn: '2026-12-28', dueDates: [], forClient: false } },
    ])
  })

  it('shows each due date counted back from the case start, flags past ones and sends them per item', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2027-01-01T02:00:00Z'))
    const bodies: unknown[] = []
    stubBulk(bodies)
    const onAdded = renderSheet(vi.fn(), { startOn: '2027-01-05', finishOn: '' })

    expect(await screen.findByText('到期 2026/12/29（開工前 7 天）')).toBeInTheDocument()
    expect(screen.getByText('到期 2027/1/4（開工前 1 天）')).toBeInTheDocument()
    expect(screen.getAllByText('已過')).toHaveLength(1)
    expect(screen.queryByText(/案件還沒填/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '加入 3 項' }))

    await vi.waitFor(() => expect(onAdded).toHaveBeenCalled())
    expect(bodies).toEqual([
      {
        url: '/api/cases/7/todos/bulk',
        body: { titles: ['向管委會申請裝修並繳保證金', '清空施工區域物品', '交付鑰匙或門禁卡'], dueOn: '', dueDates: ['2026-12-29', '2027-01-04', ''], forClient: true },
      },
    ])
  })

  it('leaves due dates empty and says so when the case lacks the finish date', async () => {
    const bodies: unknown[] = []
    stubBulk(bodies)
    const onAdded = renderSheet(vi.fn(), { startOn: '2027-01-05', finishOn: '' })

    fireEvent.click(await screen.findByRole('button', { name: '完工收尾（2 項）' }))
    expect(screen.getByText('完工前 3 天・案件沒有日期，不帶到期日')).toBeInTheDocument()
    expect(screen.getByText(/案件還沒填預計完工日，「完工前」的項目先不帶到期日/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '加入 2 項' }))

    await vi.waitFor(() => expect(onAdded).toHaveBeenCalled())
    expect(bodies).toEqual([{ url: '/api/cases/7/todos/bulk', body: { titles: ['安排細部清潔', '約業主驗收'], dueOn: '', dueDates: ['', ''], forClient: false } }])
  })

  it('switches templates with their default assignee and blocks adding nothing', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse(templates))))
    renderSheet()

    fireEvent.click(await screen.findByRole('button', { name: '完工收尾（2 項）' }))
    expect(screen.getByRole('button', { name: '自己' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByRole('checkbox', { name: '清空施工區域物品' })).toBeNull()

    fireEvent.click(screen.getByRole('checkbox', { name: '安排細部清潔' }))
    fireEvent.click(screen.getByRole('checkbox', { name: '約業主驗收' }))
    expect(screen.getByRole('button', { name: '加入 0 項' })).toBeDisabled()
    expect(screen.getByRole('link', { name: '編輯範本' })).toHaveAttribute('href', '/studio/todo-templates')
  })
})
