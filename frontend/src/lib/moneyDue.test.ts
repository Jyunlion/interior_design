import { describe, expect, it } from 'vitest'
import type { BillingReadyMilestone, PaymentMilestone, Receivable, ReceivablesOverview } from '../api/types.ts'
import { afterPayment, caseReminder, howLongText, lastContactLines, owedGroups, receivableReminder, remindersByRow, sumOf, unaskedRows, unreportedDue } from './moneyDue.ts'
import { formatMoney } from './format.ts'
import { combinedPaymentMessage, combinedReminderMessage, paymentMessage, receiptMessage, totalBilledDue } from './payments.ts'
import { barPercent, trendPeak } from './monthTrend.ts'

const receivable = (id: number, caseId: number, part: Partial<Receivable> = {}): Receivable => ({
  milestoneId: id, caseId, caseName: `案${caseId}`, name: `第 ${id} 期`, amount: 100, requestedAt: '2026-12-01T00:00:00Z', daysOutstanding: 5, status: 'requested', dueOn: '2026-12-08', ...part,
})
const ready = (id: number, caseId: number): BillingReadyMilestone => ({ milestoneId: id, caseId, caseName: `案${caseId}`, clientName: '', name: `第 ${id} 期`, amount: 200, metOn: '2026-12-10', triggerKind: 'accepted' })

describe('owedGroups', () => {
  it('puts the longest overdue first, then the nearest deadline, the default one included', () => {
    const groups = owedGroups([
      receivable(1, 1, { dueOn: '2026-12-27' }),
      receivable(2, 1, { daysOverdue: 1, dueOn: '2026-12-19' }),
      receivable(3, 2, { dueOn: '2027-01-05' }),
      receivable(4, 3, { daysOverdue: 9, dueOn: '2026-12-11', transferReported: true, reportedAmount: 60 }),
      receivable(5, 4, { dueOn: '2026-12-22' }),
    ])
    expect(groups.map(({ anchor, items }) => [anchor, items.map(({ milestoneId }) => milestoneId), sumOf(items)])).toEqual([
      ['overdue', [4, 2], 200],
      ['waiting', [5, 1, 3], 300],
    ])
    expect(owedGroups([])).toEqual([])
  })

  it('adds up what one client still has to pay without what they already reported', () => {
    const owed = [receivable(1, 1), receivable(2, 1, { transferReported: true, reportedAmount: 60 }), receivable(3, 1, { transferReported: true }), receivable(4, 2)]
    expect(unreportedDue(owed, 1)).toBe(140)
  })

  it('says how long, by when and the last contact', () => {
    const late = receivable(1, 1, { daysOverdue: 9, dueOn: '2026-12-11', lastOpenedAt: '2026-12-12T02:00:00Z', lastRemindedAt: '2026-12-15T02:00:00Z', remindCount: 2 })
    expect([howLongText(late, '2026-12-20'), ...lastContactLines(late)]).toEqual(['逾期 9 天', expect.stringMatching(/12\/12 看過$/), expect.stringMatching(/12\/15 催過 2 次$/)])
    const soon = receivable(2, 1, { dueOn: '2026-12-22' })
    expect([howLongText(soon, '2026-12-20'), howLongText(soon, '2026-12-22'), ...lastContactLines(soon)]).toEqual(['剩 2 天', '今天到期', '業主還沒打開連結'])
  })

  it('reminds before the deadline with the request text and after it with the overdue text', () => {
    const soon = receivable(2, 1, { dueOn: '2026-12-22', shareToken: 'tok', amount: 60, paidAmount: 40 })
    expect(receivableReminder(soon, null, 60)).toMatch(/第 2 期 NT\$ 100 已收到 NT\$ 40，謝謝您！尚待付款 NT\$ 60，請於 12\/22.*前付款，明細請看連結：\n.*\/s\/tok$/)
    expect(receivableReminder({ ...soon, daysOverdue: 3 }, null, 60)).toContain('原訂付款期限 12/22')
  })

  it('puts one reminder per case on its first row that can be reminded', () => {
    const rows = [receivable(1, 1, { transferReported: true }), receivable(2, 1), receivable(3, 2), receivable(4, 1), receivable(5, 3, { transferReported: true })]
    expect([...remindersByRow(rows)].map(([row, items]) => [row, items.map(({ milestoneId }) => milestoneId)])).toEqual([[2, [2, 4]], [3, [3]]])
  })

  it('lists every installment of the case in one message, and leaves out a link that was revoked', () => {
    const overdue = receivable(1, 1, { status: 'overdue', daysOverdue: 12, amount: 60, paidAmount: 40, shareToken: 'tok1' })
    const waiting = receivable(2, 1, { dueOn: '2026-12-27', shareToken: '' })
    const text = caseReminder([overdue, waiting], null, 160, '2026-12-20')
    expect(text).toContain('第 1 期 NT$ 60（付款期限 12/8')
    expect(text).toMatch(/・第 1 期.*明細：\n.*\/s\/tok1\n・第 2 期 NT\$ 100，請於 12\/27[^\n：]*前付款\n/)
    expect(text).toContain('NT$ 160')
    expect(caseReminder([overdue], null, 60, '2026-12-20')).toBe(receivableReminder(overdue, null, 60))
  })
})

describe('every LINE text that asks for money', () => {
  const report = { id: 1, amount: 30, transferredOn: '2026-12-09', accountLast5: '', note: '', reportedBy: '王先生', reportedAt: '2026-12-09T02:00:00Z' }
  const billed = (id: number, part: Partial<PaymentMilestone> = {}): PaymentMilestone => ({
    id, caseId: 1, position: id, name: `第 ${id} 期`, label: `第 ${id} 期`, amount: 1000, requestedAt: '2026-12-01T02:00:00Z', dueOn: '2026-12-22', paidAt: null, paidRecordedAt: null, paidAmount: 0, receiptNo: '', status: 'requested', shareToken: `tok${id}`, adjustments: [], ...part,
  })
  const milestones = [billed(1), billed(2, { status: 'partial', paidAmount: 400 }), billed(3, { status: 'overdue', dueOn: '2026-12-08' }), billed(4, { transferReports: [report] }), billed(5, { status: 'paid', paidAmount: 1000 }), billed(6, { status: 'pending', requestedAt: null })]
  const receivables: Receivable[] = [
    receivable(1, 1, { amount: 1000 }),
    receivable(2, 1, { amount: 600, paidAmount: 400, status: 'partial' }),
    receivable(3, 1, { amount: 1000, status: 'overdue', daysOverdue: 3 }),
    receivable(4, 1, { amount: 1000, transferReported: true, reportedAmount: 30 }),
    receivable(9, 2, { amount: 7777 }),
  ]
  const caseData = { name: '王宅', clientName: '王先生' }
  const onClientPage = totalBilledDue(milestones)
  const together = `這次共要付 ${formatMoney(onClientPage)}`

  it('states the total of the client page while other bills are open', () => {
    expect(onClientPage).toBe(3570)
    expect(unreportedDue(receivables, 1)).toBe(onClientPage)
    const due = unreportedDue(receivables, 1)
    const texts = {
      'request or reminder on the case page': paymentMessage(caseData, milestones[0], onClientPage),
      'overdue on the case page': paymentMessage(caseData, milestones[2], onClientPage),
      'rest of a part paid one': paymentMessage(caseData, milestones[1], onClientPage),
      'receipt that asks for the rest': receiptMessage(caseData, milestones[1], onClientPage),
      'before the deadline, money page': receivableReminder(receivables[0], null, due),
      'part paid, money page': receivableReminder(receivables[1], null, due),
      'first overdue nudge': receivableReminder(receivables[2], null, due),
      'part paid overdue nudge': receivableReminder({ ...receivables[2], paidAmount: 100 }, null, due),
      'second overdue nudge': receivableReminder({ ...receivables[2], remindCount: 1 }, null, due),
      'requested together': combinedPaymentMessage(caseData, [milestones[0], milestones[2]], onClientPage - 2000),
      'reminded together': combinedReminderMessage(caseData, milestones.slice(0, 2), onClientPage, '2026-12-20'),
    }
    expect(Object.entries(texts).filter(([, text]) => !text.includes(together))).toEqual([])
  })

  it('says nothing more when the amount asked is already the total', () => {
    const texts = [paymentMessage(caseData, milestones[0], 1000), receiptMessage(caseData, milestones[1], 600), receiptMessage(caseData, milestones[4], 3570), receivableReminder(receivables[0], null, 1000), receivableReminder(receivables[2], null, 1000), combinedPaymentMessage(caseData, milestones.slice(0, 1)), combinedReminderMessage(caseData, milestones.slice(0, 2), 1600, '2026-12-20')]
    expect(texts.filter((text) => text.includes('要付'))).toEqual([])
  })

  it('takes off what the client already reported', () => {
    expect(paymentMessage(caseData, milestones[3], 970)).toContain('請款通知，請於 12/22（二）前付款，扣掉您已回報的匯款，這次要付 NT$ 970，明細請看連結：')
    const reminder = combinedReminderMessage(caseData, [milestones[0], milestones[3]], 1970, '2026-12-20')
    expect(reminder).toContain('以下 2 期款項，共 NT$ 1,970')
    expect(reminder).toContain('・第 4 期 NT$ 970，')
  })
})

describe('afterPayment', () => {
  const overview = { receivables: [receivable(1, 1, { daysOverdue: 3, status: 'overdue' }), receivable(2, 2)], outstanding: 200, overdue: 100 } as ReceivablesOverview
  it('drops a settled installment and keeps the shortfall of a part paid one', () => {
    const settled = afterPayment(overview, { id: 1, amount: 100, paidAmount: 100, status: 'paid' })
    expect([settled.receivables.length, settled.outstanding, settled.overdue]).toEqual([1, 100, 0])
    const part = afterPayment(overview, { id: 1, amount: 100, paidAmount: 30, status: 'overdue' })
    expect([part.receivables[0].amount, part.receivables[0].paidAmount, part.outstanding, part.overdue]).toEqual([70, 30, 170, 70])
  })
})

describe('unaskedRows', () => {
  it('lists what can be billed per case with due retention, then advances', () => {
    const rows = unaskedRows({
      billingReady: [ready(5, 3)],
      retentionDue: [{ milestoneId: 6, caseId: 3, caseName: '案3', name: '保固金', amount: 50, retentionMonths: 12, dueOn: '2026-12-01' }],
      unbilledAdvances: [{ caseId: 1, caseName: '案1', count: 2, amount: 70 }],
    })
    expect(rows.map(({ kind, caseId, amount, to }) => [kind, caseId, amount, to])).toEqual([
      ['billable', 3, 250, '/cases/3?tab=payments#billing-due'],
      ['advance', 1, 70, '/cases/1?tab=payments'],
    ])
  })
})

describe('month trend', () => {
  it('draws every month against the largest amount, keeps small ones visible and refunds flat', () => {
    const peak = trendPeak([{ month: '2026-11', received: -500, spent: 1000 }, { month: '2026-12', received: 4000, spent: 0 }])
    expect(peak).toBe(4000)
    expect([4000, 1000, 10, 0, -500].map((amount) => barPercent(amount, peak))).toEqual([100, 25, 2, 0, 0])
    expect(barPercent(0, trendPeak([]))).toBe(0)
  })
})
