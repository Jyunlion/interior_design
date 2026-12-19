import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { TodoTemplate } from '../api/types.ts'
import TodoTemplatesPage from './TodoTemplatesPage.tsx'

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const defaults: TodoTemplate[] = [
  { name: '開工前準備', forClient: true, items: ['清空施工區域物品', '交付鑰匙或門禁卡'] },
  { name: '完工收尾', forClient: false, items: ['安排細部清潔'] },
]

describe('TodoTemplatesPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('renames, adds, removes, saves and restores the studio todo templates', async () => {
    const requests: { method: string; body: unknown }[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        const method = init?.method ?? 'GET'
        const body = init?.body ? JSON.parse(String(init.body)) : undefined
        requests.push({ method, body })
        if (method === 'PUT') {
          return Promise.resolve(jsonResponse((body as { templates: TodoTemplate[] }).templates))
        }
        return Promise.resolve(jsonResponse(defaults))
      }),
    )
    render(
      <MemoryRouter>
        <TodoTemplatesPage />
      </MemoryRouter>,
    )
    const items = await screen.findAllByLabelText(/項目（一行一項/)
    expect(items[0]).toHaveValue('清空施工區域物品\n交付鑰匙或門禁卡')

    fireEvent.change(screen.getAllByLabelText('範本名稱')[0], { target: { value: '開工前' } })
    fireEvent.click(screen.getByRole('button', { name: '刪除範本完工收尾' }))
    fireEvent.click(screen.getByRole('button', { name: '＋ 新增範本' }))
    fireEvent.change(screen.getAllByLabelText('範本名稱')[1], { target: { value: '交屋前' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    expect(await screen.findByText('「交屋前」至少寫一項待辦')).toBeInTheDocument()

    fireEvent.change(screen.getAllByLabelText(/項目（一行一項/)[1], { target: { value: '安排搬家日期\n\n準備窗簾量尺' } })
    fireEvent.click(screen.getAllByRole('checkbox', { name: '預設交辦給業主' })[1])
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    expect(await screen.findByText(/已儲存/)).toBeInTheDocument()
    expect(requests.find((request) => request.method === 'PUT')?.body).toEqual({
      templates: [
        { name: '開工前', forClient: true, items: ['清空施工區域物品', '交付鑰匙或門禁卡'] },
        { name: '交屋前', forClient: false, items: ['安排搬家日期', '準備窗簾量尺'] },
      ],
    })

    fireEvent.click(screen.getByRole('button', { name: '恢復預設範本' }))
    expect(await screen.findByText('已恢復預設範本。')).toBeInTheDocument()
    expect(requests.at(-1)?.method).toBe('DELETE')
  })
})
