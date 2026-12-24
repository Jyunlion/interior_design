import { fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { blankItem, type DraftItem } from '../lib/items.ts'
import LineItemsEditor from './LineItemsEditor.tsx'

const source = { quoteId: 3, caseId: 2, caseName: '永和陳宅', areaPing: 28, version: 1, status: 'confirmed', total: 40000, itemCount: 2, createdAt: '2026-11-02T02:00:00Z', approvedChangeOrders: 0, finalTotal: 40000, finalItemCount: 2 }
const line = (trade: string, name: string) => ({ trade, name, unit: '坪', quantityMilli: 10000, unitPrice: 2000, brandModel: '', note: '', amount: 20000, selectionId: 9 })
const quote = { id: 3, caseId: 2, version: 1, status: 'confirmed', createdAt: '2026-11-02T02:00:00Z', items: [line('拆除', '拆地磚'), line('木作', '天花板')] }

function serve(sources: unknown[]) {
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL) => {
      const url = String(input)
      const body = url.endsWith('/quote-sources') ? sources : url.endsWith('/quotes/3') ? quote : []
      return Promise.resolve(new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } }))
    }),
  )
}

function Harness({ initial }: { initial: DraftItem[] }) {
  const [items, setItems] = useState(initial)
  return (
    <>
      <LineItemsEditor items={items} onChange={setItems} caseId={7} />
      <output>{items.map(({ name, quantity, selectionId }) => `${name} ${quantity} ${selectionId ?? '-'}`).join('|')}</output>
    </>
  )
}

describe('adding from a past case', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('adds the ticked items to their trade and keeps the add sheet open', async () => {
    serve([source])
    render(<Harness initial={[{ ...blankItem('木作'), name: '天花板', unitPrice: '3800' }]} />)
    fireEvent.click(screen.getByRole('button', { name: '＋ 加項目' }))
    fireEvent.click(await screen.findByRole('button', { name: '過去的案件' }))
    const past = within(screen.getByRole('dialog', { name: '從過去的案件加入' }))
    fireEvent.click(past.getByRole('button', { name: /永和陳宅/ }))
    expect(await past.findByRole('checkbox', { name: /天花板 報價已有/ })).not.toBeChecked()
    expect(past.getByRole('button', { name: '先勾選要加入的項目' })).toBeDisabled()
    fireEvent.click(past.getByRole('button', { name: '全選拆除' }))
    fireEvent.click(past.getByRole('button', { name: '加入 1 項' }))

    const add = within(screen.getByRole('dialog', { name: '加項目' }))
    expect(add.getByRole('status')).toHaveTextContent('已從「永和陳宅」加入 1 項。')
    expect(document.querySelector('output')).toHaveTextContent('拆地磚 10 -|天花板 1 -')
    fireEvent.click(add.getByRole('button', { name: '完成（1）' }))
    expect(screen.getByRole('region', { name: '拆除' })).toHaveTextContent('拆地磚')
  })

  it('is not offered when there is no past quote', async () => {
    serve([])
    render(<Harness initial={[]} />)
    fireEvent.click(screen.getByRole('button', { name: '＋ 加項目' }))
    await screen.findByText(/項目庫還是空的/)
    expect(within(screen.getByRole('group', { name: '其他來源' })).getAllByRole('button').map((button) => button.textContent)).toEqual(['空白項目'])
  })
})
