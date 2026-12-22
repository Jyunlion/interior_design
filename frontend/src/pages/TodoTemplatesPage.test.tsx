import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { TodoTemplate } from '../api/types.ts'
import TodoTemplatesPage from './TodoTemplatesPage.tsx'

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const defaults: TodoTemplate[] = [
  {
    name: '開工前準備',
    forClient: true,
    items: [
      { title: '清空施工區域物品', anchor: 'start', daysBefore: 1 },
      { title: '交付鑰匙或門禁卡', anchor: '', daysBefore: 0 },
    ],
  },
  { name: '完工收尾', forClient: false, items: [{ title: '安排細部清潔', anchor: 'finish', daysBefore: 3 }] },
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
    fireEvent.click(screen.getByRole('button', { name: '刪除這個範本：完工收尾' }))
    fireEvent.click(screen.getByRole('button', { name: '＋ 新增範本' }))
    fireEvent.change(screen.getAllByLabelText('範本名稱')[1], { target: { value: '交屋前' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    expect(await screen.findByText('「交屋前」至少寫一項待辦')).toBeInTheDocument()

    expect(screen.getByText('到期日（1 項已設）')).toBeInTheDocument()
    expect(screen.getByLabelText('清空施工區域物品的到期日')).toHaveValue('start')
    expect(screen.getByLabelText('清空施工區域物品提前幾天')).toHaveValue(1)
    fireEvent.change(screen.getByLabelText('交付鑰匙或門禁卡的到期日'), { target: { value: 'start' } })
    fireEvent.change(screen.getByLabelText('交付鑰匙或門禁卡提前幾天'), { target: { value: '2' } })

    fireEvent.change(screen.getAllByLabelText(/項目（一行一項/)[1], { target: { value: '安排搬家日期\n\n準備窗簾量尺' } })
    fireEvent.change(screen.getByLabelText('安排搬家日期的到期日'), { target: { value: 'finish' } })
    fireEvent.change(screen.getByLabelText('安排搬家日期提前幾天'), { target: { value: '61' } })
    fireEvent.click(screen.getAllByRole('checkbox', { name: '預設交辦給業主' })[1])
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    expect(await screen.findByText('「安排搬家日期」的到期日請填 0 到 60 天')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('安排搬家日期提前幾天'), { target: { value: '14' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    expect(await screen.findByText(/已儲存/)).toBeInTheDocument()
    expect(requests.find((request) => request.method === 'PUT')?.body).toEqual({
      templates: [
        {
          name: '開工前',
          forClient: true,
          items: [
            { title: '清空施工區域物品', anchor: 'start', daysBefore: 1 },
            { title: '交付鑰匙或門禁卡', anchor: 'start', daysBefore: 2 },
          ],
        },
        {
          name: '交屋前',
          forClient: false,
          items: [
            { title: '安排搬家日期', anchor: 'finish', daysBefore: 14 },
            { title: '準備窗簾量尺', anchor: '', daysBefore: 0 },
          ],
        },
      ],
    })

    fireEvent.click(screen.getByRole('button', { name: '恢復預設範本' }))
    expect(await screen.findByText('已恢復預設範本。')).toBeInTheDocument()
    expect(requests.at(-1)?.method).toBe('DELETE')
  })
})
