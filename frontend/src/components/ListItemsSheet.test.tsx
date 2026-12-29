import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CabinetInput } from '../api/types.ts'
import { cabinetQuote, measuredForQuote } from '../lib/cabinetQuote.ts'
import ListItemsSheet from './ListItemsSheet.tsx'

const cabinet: CabinetInput = { space: '主臥', name: '衣櫃', kind: '系統櫃', form: '高櫃', widthCm: 240, depthCm: 60, heightCm: 240, toCeiling: false, door: '', board: '', hardware: '', interior: '', note: '' }

describe('ListItemsSheet', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('says what was left out before the rows, and the price hint once', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response('[]', { status: 200, headers: { 'Content-Type': 'application/json' } }))))
    const listed = measuredForQuote([cabinet, { ...cabinet, name: '矮櫃', form: '矮櫃' }, { ...cabinet, name: '書櫃', widthCm: null }])
    render(<ListItemsSheet list={cabinetQuote} listed={listed} items={[]} onApply={() => undefined} onClose={() => undefined} />)
    const rows = await screen.findAllByRole('checkbox')
    const note = screen.getByText('還沒填寬度，沒算進去：主臥書櫃')
    expect(note).toHaveClass('notice--warning')
    expect(note.compareDocumentPosition(rows[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(rows).toHaveLength(2)
    expect(screen.getAllByText('單價可以加入後再填，送出報價前要填好。')).toHaveLength(1)
  })
})
