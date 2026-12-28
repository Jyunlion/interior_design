import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { blankItem, type DraftItem } from '../lib/items.ts'
import QuoteMargin from './QuoteMargin.tsx'

const line = (trade: string, unitPrice: string, unitCost = '', deduction = false): DraftItem => ({ ...blankItem(trade), name: trade, unitPrice, unitCost, deduction })

const show = (drafts: DraftItem[], discount = 0) => render(<QuoteMargin drafts={drafts} discount={discount} editable />)

describe('QuoteMargin', () => {
  it('shows the quote margin after the discount when every item has a cost', () => {
    show([line('水電', '100000', '70000'), line('木作', '100000', '50000')], 20000)
    expect(screen.getByRole('region', { name: '報價毛利' })).toHaveTextContent(/^報價成本NT\$ 120,000報價毛利（33\.3%）NT\$ 60,000$/)
  })

  it('says at most and names each trade without costs once', () => {
    show([line('水電', '100000', '70000'), line('泥作', '50000'), line('泥作', '30000'), line('', '20000')])
    const region = screen.getByRole('region', { name: '報價毛利' })
    expect(region).toHaveTextContent('報價成本（已填的）NT$ 70,000')
    expect(region).toHaveTextContent('報價毛利最多（65%）NT$ 130,000')
    expect(region).toHaveTextContent('還有 3 項沒填成本：泥作、未分工種')
    expect(region).toHaveTextContent('只算填了成本的 1 項，毛利 30%')
  })

  it('warns when the items with a cost are already below the target, however high the rest makes it look', () => {
    show([line('水電', '100000', '90000'), line('泥作', '100000')])
    const region = screen.getByRole('region', { name: '報價毛利' })
    expect(region).toHaveTextContent('報價毛利最多（55%）')
    expect(region).toHaveTextContent('填了成本的項目，毛利低於 20%')
  })

  it('does not show a loss while selling prices are still blank', () => {
    const { unmount } = show([line('水電', '', '9000'), line('水電', '', '4200')])
    expect(screen.getByRole('region', { name: '報價毛利' })).toHaveTextContent(/^還有 2 項沒填單價，填了才算進毛利$/)
    unmount()
    show([line('水電', '', '90000'), line('木作', '10000', '7000')])
    expect(screen.getByRole('region', { name: '報價毛利' })).toHaveTextContent('報價毛利（30%）NT$ 3,000還有 1 項沒填單價，填了才算進毛利')
  })

  it('does not call a discount on a half priced quote a loss', () => {
    show([line('水電', '', '90000'), line('木作', '10000', '7000')], 5000)
    expect(screen.getByRole('region', { name: '報價毛利' })).toHaveTextContent('報價毛利還算不出來還有 1 項沒填單價')
  })

  it('gives no number when the only known cost is a saving', () => {
    show([line('木作', '3000', '2000', true), line('水電', '9000')])
    expect(screen.getByRole('region', { name: '報價毛利' })).toHaveTextContent('報價毛利還算不出來還有 1 項沒填成本：水電')
  })

  it('asks for costs before showing any figure', () => {
    show([line('水電', '100000')])
    expect(screen.queryByRole('region')).toBeNull()
    expect(screen.getByText('點項目填「成本單價」，算出報價毛利（只有你看得到）。')).toBeInTheDocument()
  })
})
