import { screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { ShareMoney } from '../../api/types.ts'
import { formatMoney } from '../../lib/format.ts'
import { renderInRouter as render } from '../../test/router.tsx'
import PaymentOverview from './PaymentOverview.tsx'

const empty = { lines: [], total: 0, paid: 0, remaining: 0 }

const money: ShareMoney = {
  contractReady: true,
  construction: {
    lines: [
      { name: '開工前', amount: 200000, status: 'paid', paidOn: '2026-12-01', paidAmount: 198000, receiptNo: 'AB-1' },
      { name: '完成 1/3', amount: 150000, status: 'overdue', dueOn: '2026-12-08', token: 'pay-overdue' },
      { name: '完工', amount: 130000, status: 'requested', dueOn: '2026-12-20', token: 'pay-requested' },
      { name: '驗收點交', amount: 0, status: 'pending' },
      { name: '保固金', amount: 50000, status: 'pending', retention: true, retentionDueOn: '2027-12-09' },
    ],
    total: 530000,
    paid: 198000,
    remaining: 282000,
  },
  retentionHeld: 50000,
  designFees: { lines: [{ name: '設計費', amount: 60000, status: 'requested', dueOn: '2026-12-08' }], total: 60000, paid: 0, remaining: 60000 },
  advances: { lines: [{ name: '代墊款', amount: 32000, status: 'paid', paidOn: '2026-12-05', paidAmount: 32000 }], total: 32000, paid: 32000, remaining: 0 },
  paidTotal: 230000,
  remainingTotal: 342000,
}

function definition(container: HTMLElement, term: string): string {
  const dt = within(container).getByText(term, { selector: 'dt' })
  return dt.nextElementSibling?.textContent ?? ''
}

describe('PaymentOverview', () => {
  it('names the bank details only when the studio has given an account', () => {
    const { rerender } = render(<PaymentOverview money={money} today="2026-12-10" />)
    expect(screen.queryByText('查看請款單與匯款資訊')).not.toBeInTheDocument()
    expect(screen.getAllByText('查看請款單').length).toBeGreaterThan(0)
    rerender(<PaymentOverview money={money} today="2026-12-10" hasAccount />)
    expect(screen.getAllByText('查看請款單與匯款資訊').length).toBeGreaterThan(0)
  })

  it('says how much of the heading total is the separate design fee and advances', () => {
    const section = (remaining: number) => ({ ...empty, total: remaining, remaining, lines: [{ name: '款', amount: remaining, status: 'pending' as const }] })
    const { rerender } = render(<PaymentOverview money={{ ...money, construction: section(1427501), designFees: section(100000), advances: empty }} today="2026-12-10" />)
    expect(screen.getByText('尚未付 NT$ 1,527,501，含設計費 NT$ 100,000')).toBeInTheDocument()
    rerender(<PaymentOverview money={{ ...money, construction: section(1427501), designFees: section(100000), advances: section(500) }} today="2026-12-10" />)
    expect(screen.getByText('尚未付 NT$ 1,528,001，含設計費 NT$ 100,000，含代墊款 NT$ 500')).toBeInTheDocument()
    rerender(<PaymentOverview money={{ ...money, construction: section(1427501), designFees: empty, advances: empty }} today="2026-12-10" />)
    expect(screen.getByText('尚未付 NT$ 1,427,501')).toBeInTheDocument()
  })

  it('says a reported transfer is waiting and marks the card only when something is due now', () => {
    const lines = (extra: object) => ({ ...money, retentionHeld: 0, designFees: empty, advances: empty, construction: { lines: [{ name: '完工', amount: 249000, status: 'requested' as const, dueOn: '2027-01-05', token: 't', ...extra }], total: 249000, paid: 0, remaining: 249000 } })
    const { rerender } = render(<PaymentOverview money={lines({})} today="2026-12-29" />)
    const card = screen.getByRole('region', { name: '款項' })
    expect(card).toHaveClass('money-card--due')
    rerender(<PaymentOverview money={lines({ transferReported: true, reportedAmount: 249000 })} today="2026-12-29" />)
    expect(card.querySelector('.share-fold__meta')).toHaveTextContent('已回報匯款 NT$ 249,000，等待設計師確認')
    expect(card).not.toHaveClass('money-card--due')
    rerender(<PaymentOverview money={lines({ transferReported: true, reportedAmount: 49000 })} today="2026-12-29" />)
    expect(card.querySelector('.share-fold__meta')).toHaveTextContent('尚未付 NT$ 200,000，已回報匯款 NT$ 49,000，等待設計師確認')
    rerender(<PaymentOverview money={lines({ status: 'pending', dueOn: undefined, token: undefined })} today="2026-12-29" />)
    expect(card).not.toHaveClass('money-card--due')
  })

  it('says it is all paid on the closed fold, and which retention comes later', () => {
    const paidUp = (extra: Partial<ShareMoney>): ShareMoney => ({
      ...money,
      construction: { lines: [{ name: '完工', amount: 249000, status: 'paid', paidOn: '2026-12-20', paidAmount: 249000 }], total: 249000, paid: 249000, remaining: 0 },
      designFees: empty,
      retentionHeld: 0,
      paidTotal: 281000,
      remainingTotal: 0,
      ...extra,
    })
    const meta = () => screen.getByRole('region', { name: '款項' }).querySelector('.share-fold__meta')
    const { rerender } = render(<PaymentOverview money={paidUp({})} today="2026-12-29" />)
    expect(meta()?.textContent).toBe('已付清')
    rerender(<PaymentOverview money={paidUp({ retentionHeld: 50000 })} today="2026-12-29" />)
    expect(meta()).toHaveTextContent('已付清，保留款 NT$ 50,000 之後再付')
    rerender(<PaymentOverview money={paidUp({ contractReady: false })} today="2026-12-29" />)
    expect(meta()?.textContent ?? '').toBe('')
    rerender(<PaymentOverview money={paidUp({ construction: empty, advances: empty, paidTotal: 0 })} today="2026-12-29" />)
    expect(meta()?.textContent ?? '').toBe('')
  })

  it('leads with what is due now, then shows each total once', () => {
    render(<PaymentOverview money={money} today="2026-12-10" />)
    const card = screen.getByRole('region', { name: '款項' })
    expect(within(card).queryByText(/還要付/)).not.toBeInTheDocument()
    expect(within(card).queryByText(/已付合計/)).not.toBeInTheDocument()
    expect(within(card).queryByRole('img')).not.toBeInTheDocument()
    expect(within(card).getAllByText('已付', { selector: 'dt' })).toHaveLength(3)

    const due = screen.getByRole('region', { name: '這次要付' })
    expect(card.querySelector('.money-due')).toBe(due)
    expect(card.querySelector('.share-fold__body')?.firstElementChild).toBe(due)
    expect(due.querySelector('.money-due__amount')).toHaveTextContent(formatMoney(340000))
    expect(within(due).getByText('共 3 筆，合計')).toBeInTheDocument()
    expect(within(due).queryByText(/請在 .* 前付款/)).not.toBeInTheDocument()
    expect(within(due).getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['/s/pay-overdue', '/s/pay-requested'])
    expect(within(due).getByText('付款期限 12/8，日期已過', { selector: '.muted' })).toBeInTheDocument()
    expect(within(due).getAllByRole('listitem').map((item) => item.querySelector('.group__title')?.textContent)).toEqual(['完成 1/3', '設計費', '完工'])
  })

  it('lists each requested installment with its own deadline instead of the earliest one for the sum', () => {
    const two: ShareMoney = {
      ...money,
      designFees: empty,
      construction: {
        ...money.construction,
        lines: [
          { name: '油漆完工', amount: 400000, status: 'requested', dueOn: '2026-12-27', token: 'pay-paint' },
          { name: '木作完工', amount: 521666, status: 'requested', dueOn: '2026-02-12', token: 'pay-wood' },
        ],
      },
    }
    render(<PaymentOverview money={two} today="2026-01-10" />)
    const due = screen.getByRole('region', { name: '這次要付' })
    expect(due.querySelector('.money-due__amount')).toHaveTextContent(formatMoney(921666))
    expect(within(due).queryByText(/請在 .* 前付款/)).not.toBeInTheDocument()
    const rows = within(due).getAllByRole('link')
    expect(rows.map((row) => row.getAttribute('href'))).toEqual(['/s/pay-wood', '/s/pay-paint'])
    expect(rows[0]).toHaveTextContent('木作完工')
    expect(rows[0]).toHaveTextContent(formatMoney(521666))
    expect(rows[0]).toHaveTextContent('付款期限 2/12')
    expect(rows[1]).toHaveTextContent('油漆完工')
    expect(rows[1]).toHaveTextContent(formatMoney(400000))
    expect(rows[1]).toHaveTextContent('付款期限 12/27')
  })

  it('tells two installments with the same name apart by contract', () => {
    const two: ShareMoney = {
      ...money,
      construction: { ...money.construction, lines: [{ name: '簽約', label: '工程款（簽約）', amount: 195300, status: 'requested', dueOn: '2026-12-29', token: 'build' }] },
      designFees: { ...empty, lines: [{ name: '簽約', label: '設計費（簽約）', amount: 31500, status: 'requested', dueOn: '2026-12-29', token: 'design' }] },
    }
    render(<PaymentOverview money={two} today="2026-12-22" />)
    const due = screen.getByRole('region', { name: '這次要付' })
    expect(within(due).getAllByRole('listitem').map((item) => item.querySelector('.group__title')?.textContent)).toEqual(['工程款（簽約）', '設計費（簽約）'])
  })

  it('reminds politely after the only deadline has passed', () => {
    const late: ShareMoney = { ...money, construction: { ...money.construction, lines: [{ name: '簽約', amount: 195300, status: 'overdue', dueOn: '2026-12-08', token: 'build' }] }, designFees: empty, advances: empty }
    const { container } = render(<PaymentOverview money={late} today="2026-12-22" />)
    expect(screen.getByText('付款期限是 2026/12/8，方便時再麻煩您安排')).toBeInTheDocument()
    expect(container).not.toHaveTextContent('逾期')
    expect(container.querySelector('.badge--overdue, .text-danger')).toBeNull()
  })

  it('groups milestones with totals, statuses and payment links', () => {
    render(<PaymentOverview money={money} />)
    const construction = screen.getByRole('region', { name: '工程款' })
    expect(definition(construction, '合約總額（含追加減）')).toBe(formatMoney(530000))
    expect(definition(construction, '已付')).toBe(formatMoney(198000))
    expect(definition(construction, '尚未付')).toBe(formatMoney(282000))
    expect(within(construction).getByText(/保固期滿後才需支付/)).toHaveTextContent(`保留款 ${formatMoney(50000)} 保固期滿後才需支付，未計入尚未付。`)
    expect(within(construction).getByText('已付 12/1')).toBeInTheDocument()
    expect(within(construction).getByText(`實收 ${formatMoney(198000)}・收據 AB-1`)).toBeInTheDocument()
    expect(construction).not.toHaveTextContent('逾期')
    expect(within(construction).getByText('付款期限 12/8，日期已過')).toHaveClass('muted')
    expect(within(construction).getByText('付款期限 12/20')).toHaveClass('muted')
    expect(within(construction).getByText('未請款')).toBeInTheDocument()
    expect(within(construction).getAllByText('待付款')).toHaveLength(2)
    expect(within(construction).queryByText('已請款')).not.toBeInTheDocument()
    expect(within(construction).getByText('保固期滿後請款')).toBeInTheDocument()
    const links = within(construction).getAllByRole('link')
    expect(links.map((link) => link.getAttribute('href'))).toEqual(['/s/pay-overdue', '/s/pay-requested'])
    expect(links[0]).toHaveTextContent('完成 1/3')

    const design = screen.getByRole('region', { name: '設計費' })
    expect(definition(design, '總額')).toBe(formatMoney(60000))
    expect(within(design).queryByRole('link')).not.toBeInTheDocument()
    const advances = screen.getByRole('region', { name: '代墊款' })
    expect(within(advances).getByText('已付 12/5')).toBeInTheDocument()
    expect(within(advances).queryByText(/收據/)).not.toBeInTheDocument()
  })

  it('waits for the confirmed quote before showing the contract total', () => {
    render(
      <PaymentOverview
        money={{
          ...money,
          contractReady: false,
          construction: empty,
          retentionHeld: 0,
          advances: empty,
          paidTotal: 0,
          remainingTotal: 60000,
        }}
      />,
    )
    expect(screen.queryByRole('region', { name: '工程款' })).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: '代墊款' })).not.toBeInTheDocument()
    expect(screen.getByRole('region', { name: '設計費' })).toBeInTheDocument()
  })

  it('says retention is due once the warranty period ends', () => {
    const due: ShareMoney = {
      ...money,
      retentionHeld: 0,
      construction: { ...money.construction, lines: [{ name: '保固金', amount: 50000, status: 'pending', retention: true, retentionDue: true, retentionDueOn: '2027-12-09' }] },
    }
    render(<PaymentOverview money={due} />)
    expect(screen.getByText('保固期滿，待設計師請款')).toBeInTheDocument()
    expect(screen.queryByText(/未計入尚未付/)).not.toBeInTheDocument()
  })

  it('renders nothing before any payment exists', () => {
    const { container } = render(
      <PaymentOverview money={{ contractReady: false, construction: empty, retentionHeld: 0, designFees: empty, advances: empty, paidTotal: 0, remainingTotal: 0 }} />,
    )
    expect(container).toBeEmptyDOMElement()
  })

  it('shows what was paid and what is still due on a part-paid milestone', () => {
    const partial: ShareMoney = {
      ...money,
      construction: {
        ...money.construction,
        lines: [
          { name: '開工前', amount: 34920, status: 'partial', dueOn: '2026-12-08', paidOn: '2026-12-03', paidAmount: 30000, token: 'pay' },
          { name: '完工', amount: 50000, status: 'paid', paidOn: '2026-12-05', paidAmount: 48000, waivedAmount: 2000 },
        ],
      },
    }
    render(<PaymentOverview money={partial} />)
    expect(screen.getByText('已付部分')).toBeInTheDocument()
    expect(screen.getByText(`已付 ${formatMoney(30000)}・尚待付款 ${formatMoney(4920)}・付款期限 12/8`)).toBeInTheDocument()
    expect(screen.getByText(`實收 ${formatMoney(48000)}・設計師折讓 ${formatMoney(2000)}`)).toBeInTheDocument()
  })

  it('tells the client in the due card that a transfer report was not confirmed', () => {
    const dismissedReport = { amount: 30000, transferredOn: '2026-12-09', reportedAt: '2026-12-09T02:00:00Z', reason: '', dismissedAt: '2026-12-11T02:00:00Z' }
    const dismissed: ShareMoney = {
      ...money,
      designFees: empty,
      construction: { ...money.construction, lines: [{ name: '開工前', amount: 30000, status: 'requested', dueOn: '2026-12-18', token: 'pay', dismissedReport }] },
    }
    render(<PaymentOverview money={dismissed} />)
    const due = screen.getByRole('region', { name: '這次要付' })
    expect(within(due).getByText('設計師尚未確認您 12/9 回報的 NT$ 30,000，可打開重新回報')).toHaveClass('text-warning')
    expect(within(due).getByRole('link')).toHaveAttribute('href', '/s/pay')
  })

  it('shows a reported transfer as waiting for the designer', () => {
    const reported: ShareMoney = {
      ...money,
      designFees: empty,
      construction: {
        ...money.construction,
        lines: [{ name: '開工前', amount: 34920, status: 'overdue', dueOn: '2026-12-08', token: 'pay', transferReported: true, reportedAmount: 34920 }],
      },
    }
    render(<PaymentOverview money={reported} />)
    const construction = screen.getByRole('region', { name: '工程款' })
    expect(within(construction).getByText('已回報匯款・等待設計師確認')).toHaveClass('badge--received')
    expect(within(construction).getByText(`回報金額 ${formatMoney(34920)}`)).toHaveClass('muted')
    expect(within(construction).queryByText('待付款')).not.toBeInTheDocument()
    expect(within(construction).queryByText('已逾期')).not.toBeInTheDocument()
    expect(within(construction).queryByText(/付款期限/)).not.toBeInTheDocument()
    const due = screen.getByRole('region', { name: '這次要付' })
    const pending = `已回報匯款 ${formatMoney(34920)}，等待設計師確認`
    expect(within(due).queryByText('目前沒有待付款')).not.toBeInTheDocument()
    expect(within(due).getAllByText(pending)).toHaveLength(2)
    expect(due.querySelector('.money-due__none')).toHaveTextContent(pending)
    expect(within(due).getByRole('link')).toHaveAttribute('href', '/s/pay')
    expect(within(construction).getByText(`尚未付含${pending}`)).toHaveClass('hint')
  })

  it('still lists every installment with its own deadline when 待您處理 lists the milestones', () => {
    render(<PaymentOverview money={money} today="2026-12-10" listedTokens={new Set(['pay-overdue', 'pay-requested'])} />)
    const due = screen.getByRole('region', { name: '這次要付' })
    expect(due.querySelector('.money-due__amount')).toHaveTextContent(formatMoney(340000))
    expect(within(due).getAllByRole('listitem')).toHaveLength(3)
    expect(within(due).getByText('設計費')).toBeInTheDocument()
    const construction = screen.getByRole('region', { name: '工程款' })
    expect(within(construction).getByRole('link', { name: /完成 1\/3/ })).toHaveAttribute('href', '/s/pay-overdue')
  })

  it('keeps asking for what a partial transfer report leaves unpaid', () => {
    const reported: ShareMoney = {
      ...money,
      designFees: empty,
      construction: {
        ...money.construction,
        lines: [{ name: '開工前', amount: 98700, status: 'requested', dueOn: '2026-12-08', token: 'pay', transferReported: true, reportedAmount: 50000 }],
      },
    }
    render(<PaymentOverview money={reported} />)
    const detail = `已回報匯款 ${formatMoney(50000)}，等待設計師確認・尚差 ${formatMoney(48700)}・付款期限 12/8`
    expect(within(screen.getByRole('region', { name: '工程款' })).getByText(detail)).toBeInTheDocument()
    const due = screen.getByRole('region', { name: '這次要付' })
    expect(due.querySelector('.money-due__amount')).toHaveTextContent(formatMoney(48700))
    expect(within(due).getByText('請在 2026/12/8 前付款')).toBeInTheDocument()
    expect(within(due).getByText(detail)).toBeInTheDocument()
    expect(within(due).getByRole('link')).toHaveTextContent(formatMoney(48700))
  })

  it('subtracts part payments from the amount due now', () => {
    const partial: ShareMoney = {
      ...money,
      designFees: empty,
      construction: { ...money.construction, lines: [{ name: '開工前', amount: 34920, status: 'partial', dueOn: '2026-12-08', paidAmount: 30000, token: 'pay' }] },
    }
    render(<PaymentOverview money={partial} />)
    const due = screen.getByRole('region', { name: '這次要付' })
    expect(due.querySelector('.money-due__amount')).toHaveTextContent(formatMoney(4920))
  })

  it('says when unrequested periods are expected without showing a due amount', () => {
    const planned: ShareMoney = {
      ...money,
      designFees: empty,
      advances: empty,
      construction: {
        ...money.construction,
        lines: [
          { name: '開工前', amount: 100000, status: 'paid', paidOn: '2026-12-01', paidAmount: 100000 },
          { name: '木作完成', amount: 100000, status: 'pending', expected: { after: 'trade_done', trade: '木作' } },
          { name: '油漆進場', amount: 100000, status: 'pending', expected: { after: 'trade_start', trade: '油漆' } },
          { name: '油漆完成', amount: 100000, status: 'pending', expected: { on: '2027-01-15' } },
          { name: '驗收', amount: 100000, status: 'pending', expected: { after: 'accepted', soon: true } },
          { name: '尾款', amount: 100000, status: 'pending', expected: { after: 'accepted' } },
          { name: '明年尾款', amount: 100000, status: 'pending', expected: { on: '2027-12-25' } },
          { name: '雜項', amount: 1000, status: 'pending' },
        ],
      },
    }
    render(<PaymentOverview money={planned} today="2026-12-10" />)
    const construction = screen.getByRole('region', { name: '工程款' })
    for (const label of ['木作完工後請款', '油漆進場後請款', '大約 1 月中旬請款', '近期請款', '驗收後請款', '大約 2027 年 12 月下旬請款', '待設計師請款']) {
      expect(within(construction).getByText(label)).toBeInTheDocument()
    }
    expect(within(construction).getAllByText('未請款')).toHaveLength(7)
    expect(within(screen.getByRole('region', { name: '這次要付' })).getByText('目前沒有待付款')).toBeInTheDocument()
  })

  it('says roughly when each unbilled period comes, marks the next one and explains the estimate once', () => {
    const outlook: ShareMoney = {
      ...money,
      advances: empty,
      designFees: { ...empty, lines: [{ name: '施工圖交付', amount: 30000, status: 'pending' }] },
      construction: {
        ...money.construction,
        lines: [
          { name: '簽約', amount: 100000, status: 'requested', dueOn: '2026-12-30' },
          { name: '木作完成', amount: 210000, status: 'pending', expected: { after: 'trade_done', trade: '木作', on: '2027-01-21' } },
          { name: '驗收', amount: 90000, status: 'pending', expected: { after: 'accepted', on: '2027-03-10' } },
          { name: '保固金', amount: 50000, status: 'pending', retention: true, retentionDueOn: '2028-03-10', expected: { on: '2028-03-10' } },
        ],
      },
    }
    const { container } = render(<PaymentOverview money={outlook} today="2026-12-23" />)
    const next = container.querySelectorAll('.installments__current')
    expect(next).toHaveLength(1)
    expect(next[0]).toHaveTextContent(`木作完成下一期未請款木作完工後請款，大約 1 月下旬`)
    expect(next[0]).toHaveTextContent(formatMoney(210000))
    expect(screen.getByText('驗收後請款，大約 3 月上旬')).toBeInTheDocument()
    expect(screen.getByText('保固期滿後請款，大約 2028 年 3 月上旬')).toBeInTheDocument()
    expect(screen.getAllByText('付款期限 12/30').length).toBeGreaterThan(0)
    expect(within(screen.getByRole('region', { name: '設計費' })).getByText('待設計師請款')).toBeInTheDocument()
    expect(screen.getAllByText(/依目前進度估計，實際以設計師請款為準/)).toHaveLength(1)
    expect(container).not.toHaveTextContent('逾期')
    expect(container).not.toHaveTextContent('2027/')
  })

  it('leaves out the estimate note when no period has a time', () => {
    render(<PaymentOverview money={money} today="2026-12-10" />)
    expect(screen.queryByText(/依目前進度估計/)).not.toBeInTheDocument()
  })

  it('notes change-order deltas on the milestone that absorbed them and links paid milestones to their receipt', () => {
    const changed: ShareMoney = {
      ...money,
      designFees: empty,
      advances: empty,
      construction: {
        ...money.construction,
        lines: [
          { name: '開工前', amount: 100000, status: 'paid', paidOn: '2026-12-01', paidAmount: 100000, token: 'receipt-1' },
          { name: '已付沒連結', amount: 50000, status: 'paid', paidOn: '2026-12-02', paidAmount: 50000 },
          { name: '中期', amount: 105100, status: 'pending', changeOrders: [{ number: 1, amount: -6900 }, { number: 2, amount: 12000 }] },
          {
            name: '完工驗收',
            amount: 90000,
            status: 'pending',
            changeOrders: [
              { number: 3, amount: 1000 },
              { number: 4, amount: -3000 },
              { number: 5, amount: 500 },
              { number: 6, amount: -500 },
            ],
          },
        ],
      },
    }
    render(<PaymentOverview money={changed} today="2026-12-10" />)
    const construction = screen.getByRole('region', { name: '工程款' })
    expect(within(construction).getByText(`含變更單 #1 減 ${formatMoney(6900)}`)).toBeInTheDocument()
    expect(within(construction).getByText(`含變更單 #2 加 ${formatMoney(12000)}`)).toBeInTheDocument()
    expect(within(construction).getByText(`含變更單 #3、#4、#5、#6 合計減 ${formatMoney(2000)}`)).toBeInTheDocument()
    expect(within(construction).getByText('29%：NT$ 100,000＋追加 NT$ 12,000－減少 NT$ 6,900')).toBeInTheDocument()
    expect(within(construction).getByText('27%：NT$ 92,000＋追加 NT$ 1,500－減少 NT$ 3,500')).toBeInTheDocument()
    expect(within(construction).getByText('15%')).toBeInTheDocument()
    const receipt = within(construction).getByRole('link', { name: /開工前/ })
    expect(receipt).toHaveAttribute('href', '/s/receipt-1')
    expect(within(receipt).getByText('查看收據')).toBeInTheDocument()
    expect(within(construction).getAllByRole('link')).toHaveLength(1)
    expect(within(construction).queryByText(/查看請款單/)).not.toBeInTheDocument()
  })

  it('shows paid net of refunds and lists each refund with its date and account', () => {
    const refunded: ShareMoney = {
      ...money,
      construction: { ...money.construction, paid: 191000 },
      refunds: [
        { refundedOn: '2026-12-02', amount: 6000, method: 'transfer', accountLast5: '12345' },
        { refundedOn: '2026-12-05', amount: 1000, method: 'cash', accountLast5: '' },
      ],
      refundedTotal: 7000,
    }
    render(<PaymentOverview money={refunded} today="2026-12-10" />)
    const construction = screen.getByRole('region', { name: '工程款' })
    expect(definition(construction, '已付')).toBe(formatMoney(191000))
    expect(within(construction).getByText(`已退還 ${formatMoney(6000)}（12/2 轉帳退還至末五碼 12345）`)).toBeInTheDocument()
    expect(within(construction).getByText(`已退還 ${formatMoney(1000)}（12/5 現金退還）`)).toBeInTheDocument()
    expect(within(construction).getByText('已付已扣掉退還給您的金額。')).toBeInTheDocument()
  })

  it('says nothing about refunds when there are none', () => {
    render(<PaymentOverview money={{ ...money, refunds: [], refundedTotal: 0 }} today="2026-12-10" />)
    expect(screen.queryByText(/已退還/)).not.toBeInTheDocument()
  })

  it('says the contract total already has the design credit taken off', () => {
    render(<PaymentOverview money={{ ...money, designCredit: 50000 }} today="2026-12-10" />)
    expect(screen.getByText(/合約總額已折抵設計費/)).toHaveTextContent('合約總額已折抵設計費 NT$ 50,000，各期不會再扣一次。')
  })
})
