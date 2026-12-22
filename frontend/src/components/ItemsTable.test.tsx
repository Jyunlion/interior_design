import { render, screen, within } from '@testing-library/react'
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
})
