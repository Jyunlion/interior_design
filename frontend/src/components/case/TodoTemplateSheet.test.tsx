import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { TodoTemplate } from '../../api/types.ts'
import TodoTemplateSheet from './TodoTemplateSheet.tsx'

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const templates: TodoTemplate[] = [
  { name: '開工前準備', forClient: true, items: ['向管委會申請裝修並繳保證金', '清空施工區域物品', '交付鑰匙或門禁卡'] },
  { name: '完工收尾', forClient: false, items: ['安排細部清潔', '約業主驗收'] },
]

function renderSheet(onAdded = vi.fn()) {
  render(
    <MemoryRouter>
      <TodoTemplateSheet caseId={7} todos={[]} onAdded={onAdded} onClose={vi.fn()} />
    </MemoryRouter>,
  )
  return onAdded
}

describe('TodoTemplateSheet', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('checks every item, lets the designer uncheck, pick an assignee and a due date, and adds them in one request', async () => {
    const bodies: unknown[] = []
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
    const onAdded = renderSheet()

    const keys = await screen.findByRole('checkbox', { name: '交付鑰匙或門禁卡' })
    expect(keys).toBeChecked()
    expect(screen.getByRole('button', { name: '業主' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText(/進度連結「待您處理」/)).toBeInTheDocument()

    fireEvent.click(keys)
    fireEvent.click(screen.getByRole('button', { name: '自己' }))
    fireEvent.change(screen.getByLabelText('到期日（選填，全部套用）'), { target: { value: '2026-12-28' } })
    fireEvent.click(screen.getByRole('button', { name: '加入 2 項' }))

    await vi.waitFor(() => expect(onAdded).toHaveBeenCalledWith({ added: [], skipped: 0 }))
    expect(bodies).toEqual([
      { url: '/api/cases/7/todos/bulk', body: { titles: ['向管委會申請裝修並繳保證金', '清空施工區域物品'], dueOn: '2026-12-28', forClient: false } },
    ])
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
