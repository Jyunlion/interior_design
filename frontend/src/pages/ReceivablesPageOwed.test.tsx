import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PaymentMilestone, Receivable, ReceivablesOverview } from '../api/types.ts'
import { todayInTaipei } from '../lib/format.ts'
import { heldServer } from '../test/heldServer.ts'
import { completeStudio } from '../test/studio.ts'
import { stubScreenWidth } from '../test/wideScreen.ts'
import ReceivablesPage from './ReceivablesPage.tsx'

const late: Receivable = { milestoneId: 2, caseId: 1, caseName: '王宅', clientName: '王太太', name: '第 2 期', amount: 400000, requestedAt: '2026-12-01T02:00:00Z', daysOutstanding: 19, status: 'overdue', dueOn: '2026-12-08', daysOverdue: 12, shareToken: 'pay2' }
const soon: Receivable = { ...late, milestoneId: 3, caseId: 2, caseName: '林宅', name: '訂金', amount: 50000, status: 'requested', dueOn: '2999-12-20', daysOverdue: 0, shareToken: 'pay3' }

function overviewOf(receivables: Receivable[]): ReceivablesOverview {
  const total = (items: Receivable[]) => items.reduce((sum, { amount }) => sum + amount, 0)
  return {
    month: '2026-12', collectedThisMonth: 0, collectedLastMonth: 0, outstanding: total(receivables), overdue: total(receivables.filter((r) => r.daysOverdue)), unbilled: 0, spentThisMonth: 0, spentLastMonth: 0,
    months: [{ month: '2026-11', received: 0, spent: 0 }, { month: '2026-12', received: 0, spent: 0 }],
    payables: [{ expenseId: 9, caseId: 1, caseName: '王宅', payee: '阿明', trade: '水電', amount: 30000, spentOn: '2026-12-03', paidOn: '', note: '' }],
    margins: [], receivables, retentionDue: [], collections: [], recentlyPaid: [],
    billingReady: [{ milestoneId: 11, caseId: 3, caseName: '陳宅', clientName: '', name: '尾款', amount: 120000, metOn: '2026-12-11', triggerKind: 'accepted' }],
  }
}

function paid(amount: number, paidAmount: number): Partial<PaymentMilestone> {
  return { id: 2, amount, paidAmount, status: paidAmount >= amount ? 'paid' : 'overdue', payments: [{ id: 77, amount: paidAmount, paidOn: '2026-12-20', receiptNo: '' }] }
}

function open(path = '/money') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ReceivablesPage />
    </MemoryRouter>,
  )
}

const switchTo = (name: RegExp) => within(screen.getByRole('navigation', { name: '該收與該付' })).getByRole('link', { name })

describe('ReceivablesPage, who owes me', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('starts with money already asked for, and what was not asked comes after it', async () => {
    heldServer({ 'GET /receivables': { body: overviewOf([soon, late]) }, 'GET /studio': { body: completeStudio }, 'GET /': { body: [] } })
    open()
    const collect = await screen.findByRole('region', { name: '該收的錢' })
    expect(within(collect).getAllByRole('group').map((group) => group.getAttribute('aria-label'))).toEqual(['逾期', '還沒到期', '可以請款'])
    expect(switchTo(/已請款未收/)).toHaveTextContent('已請款未收 逾期NT$ 400,000總共 NT$ 450,000')
    expect(switchTo(/還沒付師傅/)).toHaveTextContent('還沒付師傅 NT$ 30,000還沒到付款日')
  })

  it('records the whole amount in place, follows with the totals, and takes it back', async () => {
    let current = overviewOf([late, soon])
    const server = heldServer({
      'GET /receivables': () => ({ body: current }),
      'GET /studio': { body: completeStudio },
      'POST /payments/2/paid': () => {
        current = overviewOf([soon])
        return { body: paid(400000, 400000) }
      },
      'POST /payment-records/77/delete': () => {
        current = overviewOf([late, soon])
        return { body: paid(400000, 0) }
      },
      'GET /': { body: [] },
    })
    open()
    fireEvent.click(await screen.findByRole('button', { name: '記收款：王宅 第 2 期' }))
    const form = screen.getByRole('form', { name: '王宅 第 2 期收款' })
    expect(within(form).getByLabelText('金額')).toHaveValue('400000')
    const release = server.hold('GET /receivables')
    fireEvent.click(within(form).getByRole('button', { name: '確認收款' }))
    await waitFor(() => expect(screen.queryByRole('group', { name: '逾期' })).toBeNull())
    expect(switchTo(/已請款未收/)).toHaveTextContent('NT$ 50,000沒有逾期')
    release()
    expect(server.sent('POST', '/payments/2/paid')[0].body).toEqual({ paidAmount: 400000, paidOn: todayInTaipei(), receiptNo: '', method: 'transfer', accountLast5: '' })
    expect(screen.getByRole('link', { name: '傳收據：王宅 第 2 期' })).toHaveAttribute('href', '/cases/1?tab=payments#payment-2')
    fireEvent.click(screen.getByRole('button', { name: '復原收款：王宅 第 2 期' }))
    expect(await screen.findByText('已復原，這筆收款沒有記')).toBeInTheDocument()
    expect(screen.getByRole('group', { name: '逾期' })).toHaveTextContent('王宅')
    expect(switchTo(/已請款未收/)).toHaveTextContent('NT$ 450,000')
  })

  it('keeps a part paid row with what is left, and says why when the payment cannot be taken back', async () => {
    heldServer({
      'GET /receivables': { body: overviewOf([{ ...late, amount: 300000, paidAmount: 100000 }]) },
      'GET /studio': { body: completeStudio },
      'POST /payments/2/paid': { body: paid(400000, 100000) },
      'POST /payment-records/77/delete': { status: 409, body: { error: 'conflict' } },
      'GET /': { body: [] },
    })
    open()
    fireEvent.click(await screen.findByRole('button', { name: '記收款：王宅 第 2 期' }))
    fireEvent.change(screen.getByLabelText('金額'), { target: { value: '100000' } })
    fireEvent.click(screen.getByRole('button', { name: '確認收款' }))
    const undo = await screen.findByRole('button', { name: '復原收款：王宅 第 2 期' })
    expect(screen.queryByRole('form')).toBeNull()
    expect(screen.getByRole('group', { name: '逾期' })).toHaveTextContent('NT$ 300,000')
    fireEvent.click(undo)
    await waitFor(() => expect(undo).toBeEnabled())
    expect(screen.queryByText('已復原，這筆收款沒有記')).toBeNull()
    expect(screen.getByRole('complementary', { name: '剛記的收款' }).querySelector('[role=status]')?.children).toHaveLength(3)
  })

  it('marks what an archived case still owes', async () => {
    heldServer({ 'GET /receivables': { body: overviewOf([{ ...late, caseArchived: true }]) }, 'GET /studio': { body: completeStudio }, 'GET /': { body: [] } })
    open()
    expect(within(await screen.findByRole('group', { name: '逾期' })).getByText('王宅（已封存）')).toBeInTheDocument()
  })

  it('reminds before the deadline too, and records it', async () => {
    const server = heldServer({ 'GET /receivables': { body: overviewOf([soon]) }, 'GET /studio': { body: completeStudio }, 'POST /payments/3/reminded': { body: {} }, 'GET /': { body: [] } })
    open()
    const remind = await screen.findByRole('link', { name: '提醒付款：林宅 訂金' })
    expect(new URL(remind.getAttribute('href') ?? '').searchParams.get('text')).toContain('「林宅」訂金 NT$ 50,000 請款通知，請於 12/20')
    fireEvent.click(remind)
    await waitFor(() => expect(server.sent('POST', '/payments/3/reminded')).toHaveLength(1))
  })

  it.each([[390, '傳催款訊息（2 期）'], [1280, '催款（2 期）']])('sends one message for every installment of a case and records them all (%ipx)', async (width, label) => {
    stubScreenWidth(width)
    const next: Receivable = { ...soon, milestoneId: 4, caseId: 1, caseName: '王宅', name: '第 3 期', shareToken: 'pay4' }
    const told: Receivable = { ...next, milestoneId: 5, name: '第 4 期', transferReported: true }
    const server = heldServer({
      'GET /receivables': { body: overviewOf([late, soon, next, told]) },
      'GET /studio': { body: completeStudio },
      'POST /payments/2/reminded': { body: {} },
      'POST /payments/4/reminded': { body: {} },
      'GET /': { body: [] },
    })
    open()
    const remind = await screen.findByRole('link', { name: '傳催款訊息：王宅 2 期' })
    expect(remind).toHaveTextContent(label)
    expect(screen.getAllByRole('link', { name: /^(再?傳催款訊息|提醒付款)：/ })).toHaveLength(2)
    const text = new URL(remind.getAttribute('href') ?? '').searchParams.get('text')
    expect(text).toContain('/s/pay2')
    expect(text).toContain('/s/pay4')
    expect(text).not.toContain('第 4 期')
    expect(screen.getByRole('button', { name: '記收款：王宅 第 3 期' })).toBeInTheDocument()
    fireEvent.click(remind)
    await waitFor(() => expect(server.sent('POST', '/payments/4/reminded')).toHaveLength(1))
    expect(server.sent('POST', '/payments/2/reminded')).toHaveLength(1)
  })

  it('remembers whether she last looked at paying, while links still open their own side', async () => {
    heldServer({ 'GET /receivables': { body: overviewOf([late]) }, 'GET /studio': { body: completeStudio }, 'GET /': { body: [] } })
    const first = open()
    await screen.findByRole('region', { name: '該收的錢' })
    fireEvent.click(switchTo(/還沒付師傅/))
    expect(await screen.findByRole('region', { name: '該付的錢' })).toBeVisible()
    expect(screen.queryByRole('region', { name: '該收的錢' })).toBeNull()
    first.unmount()
    const second = open()
    expect(await screen.findByRole('region', { name: '該付的錢' })).toBeInTheDocument()
    second.unmount()
    open('/money#billable')
    expect(await screen.findByRole('region', { name: '該收的錢' })).toBeInTheDocument()
  })

  it('goes from the month total to its rows, opened', async () => {
    heldServer({ 'GET /receivables': { body: overviewOf([late]) }, 'GET /studio': { body: completeStudio }, 'GET /': { body: [] } })
    open('/money#pay')
    fireEvent.click(await screen.findByRole('link', { name: /12 月已收/ }))
    const collected = await screen.findByRole('region', { name: '本月已收' })
    expect(collected.querySelector('details')).toHaveAttribute('open')
    expect(screen.getByRole('link', { name: /12 月支出/ })).toHaveAttribute('href', '/money/report?month=2026-12')
  })

  it('shows a table with case, installment, amount, due and last contact on a laptop', async () => {
    stubScreenWidth(1280)
    heldServer({ 'GET /receivables': { body: overviewOf([late, soon]) }, 'GET /studio': { body: completeStudio }, 'GET /': { body: [] } })
    open()
    const table = await screen.findByRole('table')
    expect(within(table).getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual(['案件', '期別', '金額', '期限', '最近聯絡'])
    const row = within(table).getByRole('row', { name: /王宅/ })
    expect(row).toHaveTextContent('王宅第 2 期NT$ 400,000逾期 12 天12/8業主還沒打開連結還沒催過')
    expect(await within(row).findByRole('link', { name: '傳催款訊息：王宅 第 2 期' })).toHaveTextContent('催款')
    fireEvent.click(within(row).getByRole('button', { name: '記收款：王宅 第 2 期' }))
    expect(within(table).getByRole('form', { name: '王宅 第 2 期收款' })).toBeInTheDocument()
  })
})
