import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import type { LineItem } from '../api/types.ts'
import { toDraftItems, type DraftItem } from '../lib/items.ts'
import QuoteSpaceGaps from './QuoteSpaceGaps.tsx'

const item = (name: string, space = ''): LineItem => ({ trade: '系統櫃', name, unit: '式', quantityMilli: 1000, unitPrice: 5000, brandModel: '', note: '', space })

function Editor({ start }: { start: DraftItem[] }) {
  const [items, setItems] = useState(start)
  return (
    <>
      <QuoteSpaceGaps items={items} rooms={[]} onChange={setItems} />
      <output aria-label="空間">{items.map(({ space }) => space || '-').join(' ')}</output>
    </>
  )
}

describe('QuoteSpaceGaps', () => {
  it('shows what has no space yet and places named rooms in one tap, with a way back', () => {
    render(<Editor start={toDraftItems([item('主臥衣櫃'), item('全室配線'), item('流理台', '廚房')])} />)
    expect(screen.getByRole('region', { name: '還沒分空間的項目' })).toHaveTextContent('全室／未分 2 項')
    fireEvent.click(screen.getByRole('button', { name: '放過去' }))
    expect(screen.getByLabelText('空間')).toHaveTextContent('主臥 - 廚房')
    fireEvent.click(screen.getByRole('button', { name: '復原' }))
    expect(screen.getByLabelText('空間')).toHaveTextContent('- - 廚房')
  })
})
