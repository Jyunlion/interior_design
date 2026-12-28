import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { LineItemView, QuoteSample } from '../../api/types.ts'
import QuoteItems from './QuoteItems.tsx'

function items(count: number): LineItemView[] {
  return Array.from({ length: count }, (_, index) => ({
    trade: index % 2 ? '水電' : '木作', space: index % 2 ? '主臥' : '客廳', name: `項目${index}`, unit: '式', quantityMilli: 1000, unitPrice: 1000, brandModel: '', note: index === 1 ? '燈具另計' : '', amount: 1000,
  }))
}

const samples: QuoteSample[] = [
  { space: '客廳', photoId: 3, state: 'scheme', name: '留白', spec: '' },
  { space: '客廳', photoId: 4, state: 'proposed', name: '地板', spec: '' },
]

function renderItems(count: number, onOpenPhoto = vi.fn()) {
  render(<QuoteItems token="tok" items={items(count)} samples={samples} onOpenPhoto={onOpenPhoto} total={count * 1000} />)
  return onOpenPhoto
}

const row = (name: string) => screen.getByText(name).closest('tr')

describe('QuoteItems', () => {
  it('folds a long list by room with every subtotal in sight', () => {
    renderItems(12)
    const living = screen.getByRole('button', { name: '一、客廳 6 項' })
    expect(living).toHaveAttribute('aria-expanded', 'false')
    expect(living.closest('tr')).toHaveTextContent('NT$ 6,000')
    expect(row('項目0')).toHaveClass('items-table__folded')
    fireEvent.click(living)
    expect(row('項目0')).not.toHaveClass('items-table__folded')
    expect(row('項目1')).toHaveClass('items-table__folded')
  })

  it('starts with the arrangement the first version had', () => {
    render(<QuoteItems token="tok" items={items(4)} samples={samples} onOpenPhoto={vi.fn()} total={4000} bySpace={false} />)
    expect(screen.getByRole('button', { name: '依工種' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('unfolds and folds the whole list at once', () => {
    renderItems(12)
    fireEvent.click(screen.getByRole('button', { name: '全部展開' }))
    expect(row('項目0')).not.toHaveClass('items-table__folded')
    fireEvent.click(screen.getByRole('button', { name: '全部收合' }))
    expect(row('項目0')).toHaveClass('items-table__folded')
  })

  it('keeps a short list open without anything to unfold', () => {
    renderItems(4)
    expect(screen.queryByRole('button', { name: /全部/ })).toBeNull()
    expect(row('項目0')).not.toHaveClass('items-table__folded')
  })

  it('shows the photos of a room only by room, and opens them large', () => {
    const open = renderItems(4)
    expect(screen.getByText('還沒選定')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '看大圖：客廳 地板' }))
    expect(open).toHaveBeenCalledWith(4)
    fireEvent.click(screen.getByRole('button', { name: '依工種' }))
    expect(screen.queryByRole('list', { name: '客廳的照片' })).toBeNull()
  })
})
