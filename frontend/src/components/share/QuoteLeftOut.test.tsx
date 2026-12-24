import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { LineItemView } from '../../api/types.ts'
import QuoteLeftOut from './QuoteLeftOut.tsx'

const item = (name: string, note: string): LineItemView => ({ trade: '水電', name, unit: '式', quantityMilli: 1000, unitPrice: 1000, brandModel: '', note, amount: 1000 })

describe('QuoteLeftOut', () => {
  it('lists the exclusions first, then what single items leave out, without repeating', () => {
    render(<QuoteLeftOut exclusions={['燈具', '窗簾']} items={[item('配線', '燈具另計'), item('崁燈', '代購另計安裝')]} />)
    const section = screen.getByRole('region', { name: '不含這些' })
    expect(within(section).getAllByRole('listitem').map((row) => row.textContent)).toEqual(['燈具', '窗簾', '崁燈：代購另計安裝'])
    expect(within(section).getByRole('heading', { name: '項目裡另外註明的' })).toBeInTheDocument()
  })

  it('stays away when nothing is left out', () => {
    const { container } = render(<QuoteLeftOut items={[item('配線', '')]} />)
    expect(container).toBeEmptyDOMElement()
  })
})
