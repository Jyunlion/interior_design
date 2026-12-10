import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { blankItem, type DraftItem } from '../lib/items.ts'
import LineItemsEditor from './LineItemsEditor.tsx'

function Harness({ initial = [blankItem('木作')] }: { initial?: DraftItem[] }) {
  const [items, setItems] = useState<DraftItem[]>(initial)
  return <LineItemsEditor items={items} onChange={setItems} allowDeduction />
}

describe('LineItemsEditor', () => {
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
})
