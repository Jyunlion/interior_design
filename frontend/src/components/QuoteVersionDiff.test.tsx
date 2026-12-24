import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { QuoteVersionDiff as Diff } from '../api/types.ts'
import { totalDeltaText } from '../lib/quoteDiff.ts'
import QuoteVersionDiff from './QuoteVersionDiff.tsx'

const diff: Diff = {
  previousVersion: 1,
  added: [{ trade: '油漆', name: '全室乳膠漆', unit: '坪', quantityMilli: 30000, unitPrice: 800, amount: 24000 }],
  removed: [{ trade: '木作', name: '系統櫃', unit: '式', quantityMilli: 1000, unitPrice: 600000, amount: 600000 }],
  changed: [
    {
      before: { trade: '水電', name: '全室配線', unit: '式', quantityMilli: 1000, unitPrice: 400000, amount: 400000 },
      after: { trade: '水電', name: '全室配線', unit: '式', quantityMilli: 1000, unitPrice: 450000, amount: 450000 },
    },
  ],
  discountBefore: 0,
  discountAfter: 4000,
  totalBefore: 1000000,
  totalAfter: 470000,
  totalDelta: -530000,
}

describe('QuoteVersionDiff', () => {
  it('summarizes the total difference in the collapsed header', () => {
    render(<QuoteVersionDiff diff={diff} />)
    const summary = screen.getByText('和上一版比較（第 1 版）').closest('summary') as HTMLElement
    expect(summary).toHaveTextContent('比上一版少 NT$ 530,000')
    expect(summary.closest('details')).not.toHaveAttribute('open')
  })

  it('lists added, removed and changed items with the discount change', () => {
    render(<QuoteVersionDiff diff={diff} />)
    expect(screen.getByText('新增 1 項')).toBeInTheDocument()
    expect(screen.getByText('油漆・全室乳膠漆')).toBeInTheDocument()
    expect(screen.getByText('移除 1 項')).toBeInTheDocument()
    expect(screen.getByText('木作・系統櫃')).toBeInTheDocument()
    expect(screen.getByText('調整 1 項')).toBeInTheDocument()
    expect(screen.getByText('單價 NT$ 400,000 → NT$ 450,000')).toBeInTheDocument()
    expect(screen.getByText('小計 NT$ 400,000 → NT$ 450,000')).toBeInTheDocument()
    expect(screen.queryByText(/^數量/)).not.toBeInTheDocument()
    expect(screen.getByText('優惠折讓 NT$ 0 → NT$ 4,000')).toBeInTheDocument()
  })

  it('says when nothing changed', () => {
    render(<QuoteVersionDiff diff={{ ...diff, added: [], removed: [], changed: [], discountAfter: 0, totalAfter: 1000000, totalDelta: 0 }} />)
    expect(screen.getByText('項目、金額與條款都和上一版相同。')).toBeInTheDocument()
  })

  it('words the difference as 多 or 少', () => {
    expect(totalDeltaText(12000)).toBe('比上一版多 NT$ 12,000')
    expect(totalDeltaText(-500)).toBe('比上一版少 NT$ 500')
    expect(totalDeltaText(0)).toBe('總計和上一版相同')
  })

  it('says where a line moved when only its room changed', () => {
    const line = { trade: '油漆', name: '乳膠漆', unit: '坪', quantityMilli: 12000, unitPrice: 1200, amount: 14400 }
    render(<QuoteVersionDiff diff={{ ...diff, added: [], removed: [], changed: [{ before: line, after: { ...line, space: '主臥' } }] }} />)
    expect(screen.getByText('空間 全室／未分 → 主臥')).toBeInTheDocument()
  })

  it('shows changed brand, note, detail and terms, and can start open', () => {
    const line = { trade: '木作', name: '系統櫃', unit: '式', quantityMilli: 1000, unitPrice: 60000, amount: 60000 }
    const change = { before: { ...line, brandModel: '愛菲爾', listDetail: '寬 240 cm' }, after: { ...line, brandModel: '德國 EGGER', note: '含五金' } }
    render(<QuoteVersionDiff open diff={{ ...diff, added: [], removed: [], changed: [change], discountAfter: 0, termsChanged: true }} />)
    expect(screen.getByText('品牌型號 愛菲爾 → 德國 EGGER')).toBeVisible()
    expect(screen.getByText('備註 沒有 → 含五金')).toBeVisible()
    expect(screen.getByText('明細 寬 240 cm → 拿掉')).toBeVisible()
    expect(screen.getByText('備註與條款有修改')).toBeVisible()
    expect(screen.queryByText(/都和上一版相同。/)).toBeNull()
  })
})
