import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { TodoTemplate } from '../api/types.ts'
import GuardedRouter from '../components/GuardedRouter.tsx'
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

let requests: { method: string; body: { templates: TodoTemplate[] } }[]

const saves = () => requests.filter(({ method }) => method === 'PUT').map(({ body }) => body.templates)

const row = (name: RegExp) => screen.findByRole('button', { name })

function openPage() {
  render(
    <GuardedRouter>
      <TodoTemplatesPage />
    </GuardedRouter>,
  )
}

describe('TodoTemplatesPage', () => {
  beforeEach(() => {
    requests = []
    vi.stubGlobal(
      'fetch',
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        const method = init?.method ?? 'GET'
        const body = init?.body ? JSON.parse(String(init.body)) : undefined
        requests.push({ method, body })
        return Promise.resolve(jsonResponse(method === 'PUT' ? body.templates : defaults))
      }),
    )
  })
  afterEach(() => vi.unstubAllGlobals())

  it('lists one row per template and opens one form at a time', async () => {
    openPage()
    expect(await row(/^開工前準備/)).toHaveTextContent('開工前準備業主看得到 2 項清空施工區域物品、交付鑰匙或門禁卡')
    expect(await row(/^完工收尾/)).not.toHaveTextContent('業主看得到')
    expect(screen.queryByLabelText('範本名稱')).toBeNull()

    fireEvent.click(await row(/^開工前準備/))
    expect(screen.getByLabelText(/項目（一行一項/)).toHaveValue('清空施工區域物品\n交付鑰匙或門禁卡')
    fireEvent.click(await row(/^完工收尾/))
    await waitFor(() => expect(screen.getAllByLabelText('範本名稱')).toHaveLength(1))
    expect(saves()).toEqual([])
  })

  it('checks and saves the opened template together with the others', async () => {
    openPage()
    fireEvent.click(await row(/^開工前準備/))
    expect(screen.getByText('到期日（1 項已設）')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('範本名稱'), { target: { value: '完工收尾' } })
    fireEvent.change(screen.getByLabelText('交付鑰匙或門禁卡的到期日'), { target: { value: 'start' } })
    fireEvent.change(screen.getByLabelText('交付鑰匙或門禁卡提前幾天'), { target: { value: '61' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    expect(await screen.findByText('待辦範本「完工收尾」重複了')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('範本名稱'), { target: { value: '開工前' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    expect(await screen.findByText('「交付鑰匙或門禁卡」的到期日請填 0 到 60 天')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('交付鑰匙或門禁卡提前幾天'), { target: { value: '2' } })
    fireEvent.click(screen.getByRole('checkbox', { name: /交給業主做/ }))
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    expect(await screen.findByText(/已儲存/)).toBeInTheDocument()
    expect(saves()).toEqual([
      [
        {
          name: '開工前',
          forClient: false,
          items: [
            { title: '清空施工區域物品', anchor: 'start', daysBefore: 1 },
            { title: '交付鑰匙或門禁卡', anchor: 'start', daysBefore: 2 },
          ],
        },
        defaults[1],
      ],
    ])
    expect(await row(/^開工前/)).toHaveAttribute('aria-expanded', 'false')
  })

  it('saves what was typed when another row is opened and can take it back', async () => {
    openPage()
    fireEvent.click(await row(/^開工前準備/))
    fireEvent.change(screen.getByLabelText('範本名稱'), { target: { value: '開工前' } })
    fireEvent.click(await row(/^完工收尾/))
    fireEvent.click(await screen.findByRole('button', { name: '復原「開工前準備」' }))
    await row(/^開工前準備/)
    expect(saves().map(([first]) => first.name)).toEqual(['開工前', '開工前準備'])
  })

  it('adds a template, and drops it again when the automatic save is taken back', async () => {
    openPage()
    fireEvent.click(await screen.findByRole('button', { name: '＋ 新增範本' }))
    fireEvent.change(screen.getByLabelText('範本名稱'), { target: { value: '交屋前' } })
    fireEvent.change(screen.getByLabelText(/項目（一行一項/), { target: { value: '安排搬家日期\n\n準備窗簾量尺' } })
    fireEvent.click(await row(/^完工收尾/))
    fireEvent.click(await screen.findByRole('button', { name: '復原「交屋前」' }))
    await waitFor(() => expect(saves()).toHaveLength(2))
    expect(saves().map((templates) => templates.map(({ name }) => name))).toEqual([
      ['開工前準備', '完工收尾', '交屋前'],
      ['開工前準備', '完工收尾'],
    ])
  })

  it('asks before deleting a template or replacing them all with the examples', async () => {
    openPage()
    fireEvent.click(await row(/^完工收尾/))
    fireEvent.click(screen.getByRole('button', { name: '刪除這個範本：完工收尾' }))
    expect(saves()).toEqual([])
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: '確定刪除' }))
    await waitFor(() => expect(saves()).toEqual([[defaults[0]]]))

    fireEvent.click(await screen.findByRole('button', { name: '全部換回範例' }))
    expect(requests.at(-1)?.method).toBe('PUT')
    fireEvent.click(screen.getByRole('button', { name: '確定全部換回' }))
    expect(await row(/^完工收尾/)).toBeVisible()
    expect(requests.at(-1)?.method).toBe('DELETE')
  })
})
