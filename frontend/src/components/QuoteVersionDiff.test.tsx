import { render, screen, within } from '@testing-library/react'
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

const plain = (element: HTMLElement | null | undefined) => element?.textContent?.replaceAll('\u00a0', ' ')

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
    expect(plain(screen.getByText('優惠折讓').closest('p'))).toBe('優惠折讓−NT$ 4,000NT$ 0 → NT$ 4,000')
  })

  it('gives every row its signed difference and ends on the total', () => {
    render(<QuoteVersionDiff diff={{ ...diff, taxBefore: 50000, taxAfter: 23500, totalAfter: 443500, totalDelta: -556500 }} />)
    const amount = (label: string) => plain(screen.getByText(label).parentElement?.querySelector<HTMLElement>('.quote-diff__amount'))
    expect(['油漆・全室乳膠漆', '木作・系統櫃', '水電・全室配線', '優惠折讓', '營業稅', '總計'].map(amount)).toEqual([
      '+NT$ 24,000', '−NT$ 600,000', '+NT$ 50,000', '−NT$ 4,000', '−NT$ 26,500', '−NT$ 556,500',
    ])
  })

  it('compares terms and exclusions line by line', () => {
    render(
      <QuoteVersionDiff
        open
        diff={{
          ...diff,
          termsChanged: true,
          terms: { added: [], removed: ['完工後保固半年'], changed: [{ before: '報價有效期限 14 天', after: '報價有效期限 30 天' }] },
          exclusions: { added: ['窗簾'], removed: ['燈具'], changed: [], moved: ['冷氣設備'] },
        }}
      />,
    )
    const rows = (title: string) => within(screen.getByRole('heading', { name: title }).parentElement as HTMLElement).getAllByRole('listitem').map(plain)
    expect(rows('不含的項目')).toEqual(['這版不含窗簾', '不再列不含燈具', '原本就寫在條款裡：冷氣設備'])
    expect(rows('備註與條款')).toEqual(['拿掉完工後保固半年', '改寫原本：報價有效期限 14 天改成：報價有效期限 30 天'])
    expect(screen.getByText('30', { selector: 'mark' })).toBeInTheDocument()
  })

  it('lists postponed items apart from removed ones', () => {
    const wardrobe = { ...diff.removed[0], name: '主臥衣櫃', amount: 92000, later: true }
    render(<QuoteVersionDiff open diff={{ ...diff, removed: [...diff.removed, wardrobe] }} />)
    const names = (title: string) => within(screen.getByRole('heading', { name: title }).parentElement as HTMLElement).getAllByRole('strong').map(plain)
    expect(names('之後再做 1 項')).toEqual(['木作・主臥衣櫃'])
    expect(names('移除 1 項')).toEqual(['木作・系統櫃'])
  })

  it('says when nothing changed', () => {
    render(<QuoteVersionDiff diff={{ ...diff, added: [], removed: [], changed: [], discountAfter: 0, totalAfter: 1000000, totalDelta: 0 }} />)
    expect(screen.getByText('項目、金額、條款與付款分期都和上一版相同。')).toBeInTheDocument()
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
    expect(screen.getByText('備註與條款只改了順序或編號')).toBeVisible()
    expect(screen.queryByText(/都和上一版相同。/)).toBeNull()
  })

  it('lists replanned installments and sums up those that only followed the total', () => {
    const installments: Diff['installments'] = {
      changed: [
        { before: { number: 1, name: '簽約', amount: 150000, percent: 30, after: 'quote_confirmed' }, after: { number: 1, name: '簽約', amount: 100000, percent: 20, after: 'quote_confirmed' } },
        { before: { number: 2, name: '木作', amount: 200000, percent: 40, after: 'trade_done', trade: '木作' }, after: { number: 3, name: '木作與油漆', amount: 200000, percent: 40, after: 'accepted' }, moved: true },
        { before: { number: 4, name: '第 4 期', amount: 50000, percent: 10 }, after: { number: 4, name: '第 4 期', amount: 50000, percent: 10, retentionMonths: 12 } },
      ],
      added: [{ number: 2, name: '泥作', amount: 50000, percent: 10, after: 'trade_start', trade: '泥作' }],
      removed: [{ number: 3, name: '油漆', amount: 100000, percent: 20 }],
      rescaled: 1,
    }
    render(<QuoteVersionDiff open diff={{ ...diff, installments }} />)
    const rows = within(screen.getByText('付款分期有調整').parentElement as HTMLElement).getAllByRole('listitem').map((row) => [...row.childNodes].map((node) => node.textContent?.replaceAll('\u00a0', ' ')).join('|'))
    expect(rows).toEqual([
      '第 1 期 簽約|金額 NT$ 150,000 → NT$ 100,000|比例 30% → 20%',
      '新增 第 2 期 泥作|NT$ 50,000（10%），泥作進場後請款',
      '第 3 期 木作與油漆|順序 第 2 期 → 第 3 期|名稱 木作 → 木作與油漆|請款時間 木作完工後請款 → 驗收後請款',
      '第 4 期|請款時間 沒有指定 → 保固 12 個月期滿後請款',
      '取消 原第 3 期 油漆|NT$ 100,000（20%）',
      '另外 |1| 期，金額照新總計等比例調整',
    ])
  })

  it('needs one line when every installment only followed the total', () => {
    render(<QuoteVersionDiff open diff={{ ...diff, installments: { added: [], removed: [], changed: [], rescaled: 3 } }} />)
    expect(screen.getByText('付款分期 3 期，金額照新總計等比例調整')).toBeInTheDocument()
    expect(screen.queryByText('付款分期有調整')).toBeNull()
  })

  it('does not call the versions the same when only the installments changed', () => {
    const same = { ...diff, added: [], removed: [], changed: [], discountAfter: 0, totalAfter: 1000000, totalDelta: 0 }
    const moved = { before: { number: 1, name: '簽約', amount: 30, percent: 30 }, after: { number: 1, name: '簽約', amount: 40, percent: 40 } }
    render(<QuoteVersionDiff open diff={{ ...same, installments: { added: [], removed: [], changed: [moved] } }} />)
    expect(screen.queryByText(/都和上一版相同/)).toBeNull()
  })
})
