import { fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { blankItem, type DraftItem } from '../lib/items.ts'
import LineItemsEditor from './LineItemsEditor.tsx'

function Harness({ initial = [blankItem('木作')] }: { initial?: DraftItem[] }) {
  const [items, setItems] = useState<DraftItem[]>(initial)
  return <LineItemsEditor items={items} onChange={setItems} allowDeduction />
}

describe('LineItemsEditor', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('opens an unnamed item, updates the total while typing and supports deductions', () => {
    render(<Harness />)
    fireEvent.change(screen.getByLabelText('數量'), { target: { value: '2.5' } })
    fireEvent.change(screen.getByLabelText('單價（元）'), { target: { value: '3333' } })
    expect(screen.getByText('合計').textContent).toContain('NT$ 8,333')

    fireEvent.click(screen.getByLabelText('減項'))
    expect(screen.getByText('合計').textContent).toContain('-NT$ 8,333')
  })

  it('adds a blank item that keeps the previous trade and opens only that item', () => {
    render(<Harness />)
    fireEvent.click(screen.getByRole('button', { name: '新增空白項目' }))
    const trades = screen.getAllByLabelText('工種') as HTMLInputElement[]
    expect(trades).toHaveLength(1)
    expect(trades[0].value).toBe('木作')
    expect(screen.getAllByRole('button', { expanded: false })).toHaveLength(1)
  })

  it('keeps named items collapsed until tapped and can duplicate one', () => {
    const named = { ...blankItem('油漆'), name: '全室乳膠漆', quantity: '32', unit: '坪', unitPrice: '2200' }
    render(<Harness initial={[named]} />)
    expect(screen.queryByLabelText('數量')).not.toBeInTheDocument()
    expect(screen.getByText('32 坪 × NT$ 2,200')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /全室乳膠漆/ }))
    fireEvent.click(screen.getByRole('button', { name: '複製一項' }))
    expect(screen.getAllByText('32 坪 × NT$ 2,200')).toHaveLength(2)
    expect(screen.getByText('合計').textContent).toContain('NT$ 140,800')
  })

  it('offers to put items in the order the client will see', () => {
    const named = (trade: string, name: string): DraftItem => ({ ...blankItem(trade), name })
    render(<Harness initial={[named('拆除', '拆地磚'), named('木作', '天花板'), named('拆除', '拆櫃子')]} />)
    fireEvent.click(screen.getByRole('button', { name: '依工種排列（業主看到的順序）' }))
    const names = screen.getAllByRole('button', { expanded: false }).map((row) => row.textContent ?? '')
    expect(names.map((text) => text.includes('拆櫃子'))).toEqual([false, true, false])
    expect(screen.queryByRole('button', { name: '依工種排列（業主看到的順序）' })).not.toBeInTheDocument()
  })

  it('adds several catalog items before closing the picker', async () => {
    const catalog = [
      { id: 1, trade: '木作', name: '天花板', unit: '坪', unitPrice: 3800, brandModel: '', unitCost: 0, useCount: 3 },
      { id: 2, trade: '油漆', name: '乳膠漆', unit: '坪', unitPrice: 1200, brandModel: '', unitCost: 0, useCount: 2 },
    ]
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response(JSON.stringify(catalog), { headers: { 'Content-Type': 'application/json' } }))),
    )
    render(<Harness initial={[]} />)
    fireEvent.click(screen.getByRole('button', { name: '從項目庫加入' }))
    const sheet = within(screen.getByRole('dialog'))
    fireEvent.click(await sheet.findByRole('button', { name: /天花板/ }))
    fireEvent.click(sheet.getByRole('button', { name: /乳膠漆/ }))
    fireEvent.click(sheet.getByRole('button', { name: /天花板/ }))
    expect(sheet.getByText('已加入 ×2')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '完成（3）' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByText('合計').textContent).toContain('NT$ 8,800')
  })

  it('adds a whole bundle, dropping the untouched blank row and noting refreshed prices', async () => {
    const bundle = {
      id: 7,
      name: '浴室翻新',
      total: 21500,
      updatedAt: '2026-12-11T00:00:00Z',
      items: [
        { trade: '拆除', name: '浴室拆除', unit: '式', quantityMilli: 1000, unitPrice: 18000, brandModel: '', note: '' },
        { trade: '泥作', name: '壁磚', unit: '坪', quantityMilli: 2000, unitPrice: 1750, brandModel: '', note: '' },
      ],
    }
    const expanded = { items: [bundle.items[0], { ...bundle.items[1], unitPrice: 2000, unitCost: 1500 }], refreshed: 1 }
    const fetchMock = vi.fn((input: RequestInfo | URL) =>
      Promise.resolve(
        new Response(JSON.stringify(String(input).endsWith('/items') ? expanded : [bundle]), { headers: { 'Content-Type': 'application/json' } }),
      ),
    )
    vi.stubGlobal('fetch', fetchMock)
    render(<Harness />)
    fireEvent.click(screen.getByRole('button', { name: '加入套組' }))
    fireEvent.click(await within(screen.getByRole('dialog')).findByRole('button', { name: /浴室翻新/ }))
    expect(await screen.findByText('已加入「浴室翻新」2 項，其中 1 項單價已更新為項目庫最新價。點項目改數量。')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByText(/未命名/)).not.toBeInTheDocument()
    expect(screen.getByText('合計').textContent).toContain('NT$ 22,000')
    expect(String(fetchMock.mock.calls[1][0])).toContain('/api/quote-bundles/7/items')
  })

  it('saves the chosen items as a bundle without deductions', async () => {
    const named = (trade: string, name: string, deduction = false): DraftItem => ({ ...blankItem(trade), name, unitPrice: '1000', quantity: '2', deduction })
    const fetchMock = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body))
      return Promise.resolve(
        new Response(JSON.stringify({ ...body, id: 3, total: 2000, updatedAt: '2026-12-11T00:00:00Z' }), { status: 201, headers: { 'Content-Type': 'application/json' } }),
      )
    })
    vi.stubGlobal('fetch', fetchMock)
    render(<Harness initial={[named('拆除', '拆地磚'), named('木作', '天花板'), named('木作', '退掉的櫃子', true)]} />)
    fireEvent.click(screen.getByRole('button', { name: '存成套組' }))
    const sheet = within(screen.getByRole('dialog'))
    expect(sheet.queryByText(/退掉的櫃子/)).not.toBeInTheDocument()
    expect(sheet.getByText(/減項和沒有名稱的項目不會存（1 項）/)).toBeInTheDocument()
    fireEvent.click(sheet.getByRole('checkbox', { name: /天花板/ }))
    fireEvent.change(sheet.getByLabelText('套組名稱'), { target: { value: ' 地坪 ' } })
    fireEvent.click(sheet.getByRole('button', { name: '存成套組（1 項）' }))
    expect(await screen.findByText('已存成套組「地坪」（1 項），可在項目庫頁管理。')).toBeInTheDocument()
    const [url, init] = fetchMock.mock.calls[0]
    expect(String(url)).toContain('/api/quote-bundles')
    expect(JSON.parse(String(init?.body))).toEqual({
      name: '地坪',
      items: [{ trade: '拆除', name: '拆地磚', unit: '式', quantityMilli: 2000, unitPrice: 1000, brandModel: '', note: '' }],
    })
  })
})
