import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { blankItem, type DraftItem } from '../lib/items.ts'
import LineItemsEditor from './LineItemsEditor.tsx'

function Harness() {
  const [items, setItems] = useState<DraftItem[]>([blankItem('木作')])
  return <LineItemsEditor items={items} onChange={setItems} allowDeduction />
}

describe('LineItemsEditor', () => {
  it('updates the total while typing and supports deductions', () => {
    render(<Harness />)
    fireEvent.change(screen.getByLabelText('數量'), { target: { value: '2.5' } })
    fireEvent.change(screen.getByLabelText('單價（元）'), { target: { value: '3333' } })
    expect(screen.getByText('合計').textContent).toContain('NT$ 8,333')

    fireEvent.click(screen.getByLabelText('減項'))
    expect(screen.getByText('合計').textContent).toContain('-NT$ 8,333')
  })

  it('adds a blank item that keeps the previous trade', () => {
    render(<Harness />)
    fireEvent.click(screen.getByRole('button', { name: '新增空白項目' }))
    const trades = screen.getAllByLabelText('工種') as HTMLInputElement[]
    expect(trades).toHaveLength(2)
    expect(trades[1].value).toBe('木作')
  })
})
