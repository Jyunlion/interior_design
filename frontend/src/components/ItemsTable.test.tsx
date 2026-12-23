import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { LineItemView } from '../api/types.ts'
import ItemsTable from './ItemsTable.tsx'

const added: LineItemView = { trade: '木作', name: '書櫃', unit: '式', quantityMilli: 1000, unitPrice: 30000, brandModel: '', note: '', amount: 30000 }
const removed: LineItemView = { trade: '地板', name: '超耐磨地板', unit: '坪', quantityMilli: -4000, unitPrice: 6500, brandModel: '', note: '', amount: -26000 }

describe('ItemsTable', () => {
  it('marks reduction items and writes their quantity and amount as 減', () => {
    render(<ItemsTable items={[removed]} total={-26000} change />)
    const row = screen.getByText('超耐磨地板').closest('tr') as HTMLElement
    expect(within(row).getByText('減項')).toBeInTheDocument()
    expect(within(row).getByText('減 4 坪 × NT$ 6,500')).toBeInTheDocument()
    expect(within(row).getByText('減 NT$ 26,000')).toBeInTheDocument()
    expect(screen.queryByText(/-/)).not.toBeInTheDocument()
    const footer = screen.getByText('合計減少').closest('tr') as HTMLElement
    expect(within(footer).getByText('NT$ 26,000')).toBeInTheDocument()
  })

  it('says which cabinets a line covers', () => {
    render(<ItemsTable items={[{ ...added, name: '系統櫃 高櫃', listDetail: '主臥衣櫃 寬 240 cm、玄關鞋櫃 寬 120 cm' }]} total={30000} />)
    expect(screen.getByText('含：主臥衣櫃 寬 240 cm、玄關鞋櫃 寬 120 cm')).toBeInTheDocument()
  })

  it('keeps NT$ and the unit price on one line', () => {
    render(<ItemsTable items={[added]} total={30000} />)
    expect(screen.getByText('1 式 × NT$ 30,000').textContent).toContain('NT$\u00a030,000')
  })

  it('labels a change order total as 追加 when it adds money', () => {
    render(<ItemsTable items={[added, removed]} total={4000} change />)
    const footer = screen.getByText('合計追加').closest('tr') as HTMLElement
    expect(within(footer).getByText('NT$ 4,000')).toBeInTheDocument()
    expect(screen.getByText('書櫃').closest('tr')).not.toHaveTextContent('減')
  })

  it('shows the business tax between the subtotal and the tax-included total', () => {
    render(<ItemsTable items={[added]} total={28350} discount={3000} tax={1350} />)
    expect(within(screen.getByRole('table').querySelector('tfoot') as HTMLElement).getAllByText('NT$ 30,000')).toHaveLength(1)
    expect(within(screen.getByText('營業稅 5%').closest('tr') as HTMLElement).getByText('NT$ 1,350')).toBeInTheDocument()
    expect(within(screen.getByText('合計（含稅）').closest('tr') as HTMLElement).getByText('NT$ 28,350')).toBeInTheDocument()
  })

  it('keeps the plain 合計 label on quotes', () => {
    render(<ItemsTable items={[added]} total={30000} />)
    expect(screen.getByText('合計')).toBeInTheDocument()
    expect(screen.queryByText('減項')).not.toBeInTheDocument()
  })

  describe('with rooms', () => {
    const painted: LineItemView = { trade: '油漆', name: '乳膠漆', unit: '坪', quantityMilli: 12700, unitPrice: 1200, brandModel: '', note: '', amount: 15240, space: '主臥' }
    const cabinet: LineItemView = { ...added, space: '主臥' }
    const cleaning: LineItemView = { trade: '清潔', name: '細清', unit: '式', quantityMilli: 1000, unitPrice: 9000, brandModel: '', note: '', amount: 9000 }
    const headingRows = () => [...document.querySelectorAll('.items-table__group')].map((row) => [row.querySelector('th')?.textContent, row.querySelector('td:last-child')?.textContent])

    it('switches between trades and rooms with the same subtotal, discount and tax', () => {
      render(<ItemsTable items={[painted, cabinet, cleaning]} total={56322} discount={600} tax={2682} />)
      const footer = () => document.querySelector('tfoot')?.textContent
      const before = footer()
      expect(headingRows()).toEqual([
        ['一、油漆工程', 'NT$ 15,240'],
        ['二、木作工程', 'NT$ 30,000'],
        ['三、清潔工程', 'NT$ 9,000'],
      ])
      expect(screen.getByRole('button', { name: '依工種' })).toHaveAttribute('aria-pressed', 'true')
      fireEvent.click(screen.getByRole('button', { name: '依空間' }))
      expect(headingRows()).toEqual([
        ['一、主臥', 'NT$ 45,240'],
        ['二、全室／未分', 'NT$ 9,000'],
      ])
      expect(footer()).toBe(before)
      expect(before).toContain('NT$ 54,240')
    })

    it('has a room column for print in the trade view', () => {
      render(<ItemsTable items={[painted, cleaning]} total={24240} />)
      expect([...document.querySelectorAll('tbody .items-table__print-space')].map((cell) => cell.textContent)).toEqual(['', '主臥', '', ''])
    })

    it('has no switch and no room column when no item has a room', () => {
      render(<ItemsTable items={[added, cleaning]} total={39000} />)
      expect(screen.queryByRole('group', { name: '明細排列方式' })).not.toBeInTheDocument()
      expect(document.querySelector('.items-table__print-space')).toBeNull()
    })
  })
})
