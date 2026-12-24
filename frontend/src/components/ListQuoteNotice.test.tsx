import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import type { DraftItem } from '../lib/items.ts'
import { outletQuote } from '../lib/outletQuote.ts'
import ListQuoteNotice from './ListQuoteNotice.tsx'
import { countOutlets } from '../lib/outlets.ts'

const line: DraftItem = { key: 'q1', trade: '水電', name: '雙插', unit: '處', quantity: '12', unitPrice: '850', brandModel: '', note: '', deduction: false, outlet: { kind: '雙插', count: 12, detail: '客廳 8 處、主臥 4 處' } }

it('offers only the new split when the quoted quantity still holds', () => {
  const onChange = vi.fn()
  const counts = countOutlets([{ space: '客廳', kind: '雙插', quantity: 6 }, { space: '主臥', kind: '雙插', quantity: 6 }])
  render(<ListQuoteNotice list={outletQuote} listed={{ counts, note: '' }} items={[line]} onChange={onChange} />)
  expect(screen.getByRole('region', { name: '開關插座表改過了' })).toHaveTextContent('雙插：數量不變，現在是 客廳 6 處、主臥 6 處')
  expect(screen.queryByRole('button', { name: '維持報價數量' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: '更新明細' }))
  expect(onChange).toHaveBeenCalledWith([{ ...line, outlet: { kind: '雙插', count: 12, detail: '客廳 6 處、主臥 6 處' } }])
})
