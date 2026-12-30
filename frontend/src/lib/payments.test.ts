import { describe, expect, it } from 'vitest'
import type { PaymentMilestone, Receivable } from '../api/types.ts'
import { batchReceiptMessage, billingByCase, checkBankText, combinedPaymentMessage, combinedReminderMessage, unpaidRequested, overdueNudgeMessage, newestPayment, remindedText, dismissedReportMessage, overpaymentOffsetHint, partlyPaid, paymentBalanceText, paymentDeleteEffects, paymentMessage, paymentMethodLabel, readPayment, receiptMessage, totalBilledDue, transferBatches, transferReportSummary } from './payments.ts'
import { combinedPaymentTotal, installmentLabel } from './installments.ts'
import { paymentShortfall, paymentDueText, dismissedReportNotice, dismissedReportBrief, transferPendingText, suggestedTransferAmount, paymentMethodText } from './paymentText.ts'

const milestone: PaymentMilestone = {
  id: 1,
  caseId: 1,
  position: 2,
  name: '第 2 期',
  label: '工程款（第 2 期）',
  amount: 400000,
  requestedAt: '2026-12-01T02:00:00Z',
  paidAt: null,
  paidRecordedAt: null,
  paidAmount: 0,
  receiptNo: '',
  status: 'requested',
  shareToken: 'abc',
  adjustments: [],
}

describe('paymentMessage', () => {
  it('writes a plain request notice', () => {
    expect(paymentMessage({ name: '王宅', clientName: '王先生' }, milestone)).toBe(
      '王先生您好，「王宅」工程款（第 2 期） NT$ 400,000 請款通知，明細請看連結：',
    )
  })

  it('asks the client to pay by the due date', () => {
    expect(paymentMessage({ name: '王宅', clientName: '王先生' }, { ...milestone, dueOn: '2026-12-08' })).toBe(
      '王先生您好，「王宅」工程款（第 2 期） NT$ 400,000 請款通知，請於 12/8（二）前付款，明細請看連結：',
    )
  })

  it('does not repeat the client name when the case name already has it', () => {
    expect(paymentMessage({ name: '林太太 中和浴室翻新', clientName: '林太太' }, milestone)).toMatch(/^您好，「林太太 中和浴室翻新」/)
  })

  it('mentions the passed due date in an overdue follow-up', () => {
    expect(paymentMessage({ name: '王宅', clientName: '' }, { ...milestone, status: 'overdue', dueOn: '2026-12-08' })).toBe(
      '您好，「王宅」工程款（第 2 期） NT$ 400,000 已於 2026/12/1 請款（付款期限 12/8（二）），目前還沒收到款項，想跟您確認一下，方便的話再麻煩安排，明細請看連結：',
    )
  })

  it('writes a polite follow-up with the request date once overdue', () => {
    expect(paymentMessage({ name: '王宅', clientName: '' }, { ...milestone, status: 'overdue' })).toBe(
      '您好，「王宅」工程款（第 2 期） NT$ 400,000 已於 2026/12/1 請款，目前還沒收到款項，想跟您確認一下，方便的話再麻煩安排，明細請看連結：',
    )
  })
})

describe('the total the client page shows', () => {
  const caseData = { name: '王宅', clientName: '王先生' }
  const billed = { ...milestone, dueOn: '2026-12-08' }

  it('is in the message of one bill while other bills are still unpaid', () => {
    expect(paymentMessage(caseData, billed, 452259)).toBe(
      '王先生您好，「王宅」工程款（第 2 期） NT$ 400,000 請款通知，請於 12/8（二）前付款，連同其他還沒付的，這次共要付 NT$ 452,259，明細請看連結：',
    )
    expect(paymentMessage(caseData, billed, 400000)).not.toContain('共要付')
  })

  it('is in the message of several bills when an earlier one is unpaid', () => {
    expect(combinedPaymentMessage(caseData, [billed, { ...billed, amount: 50000 }], 30000)).toContain('連同之前還沒付的 NT$ 30,000，這次共要付 NT$ 480,000。')
    expect(combinedPaymentMessage(caseData, [billed, { ...billed, amount: 50000 }])).not.toContain('共要付')
  })

  it('adds up billed amounts without what was paid or reported', () => {
    const report = { id: 1, amount: 60000, transferredOn: '2026-12-09', accountLast5: '', note: '', reportedBy: '王先生', reportedAt: '2026-12-09T02:00:00Z' }
    const rest: PaymentMilestone[] = [
      { ...billed, status: 'partial', paidAmount: 100000 },
      { ...billed, transferReports: [report] },
      { ...billed, status: 'paid', paidAmount: 400000 },
      { ...billed, status: 'pending', requestedAt: null },
    ]
    expect(totalBilledDue(rest)).toBe(640000)
  })
})

describe('receiptMessage', () => {
  const paid: PaymentMilestone = { ...milestone, status: 'paid', paidAt: '2026-12-05T00:00:00Z', paidAmount: 398000 }

  it('thanks the client with the amount received, date and receipt number', () => {
    expect(receiptMessage({ name: '王宅', clientName: '王先生' }, { ...paid, receiptNo: 'AB-12345678' })).toBe(
      '王先生您好，「王宅」工程款（第 2 期） NT$ 398,000 已於 2026/12/5 收到，謝謝您！收款收據（發票／收據號碼 AB-12345678）請看連結：',
    )
  })

  it('leaves out the receipt number when there is none', () => {
    expect(receiptMessage({ name: '王宅', clientName: '' }, paid)).toBe('您好，「王宅」工程款（第 2 期） NT$ 398,000 已於 2026/12/5 收到，謝謝您！收款收據請看連結：')
  })
})

describe('checkBankText', () => {
  it.each([
    ['12345', '先看存摺或網銀，末五碼 12345 的 NT$ 24,000 真的入帳了再確認。'],
    ['', '先看存摺或網銀，NT$ 24,000 真的入帳了再確認。'],
  ])('tells what to look for with last five digits %j', (accountLast5, text) => {
    expect(checkBankText({ amount: 24000, accountLast5 })).toBe(text)
  })
})

describe('batchReceiptMessage', () => {
  const receipts = [
    { milestoneId: 2, milestoneName: '工程款（第 2 期）', amount: 150000, paidOn: '2026-12-09', shareToken: 'tok2' },
    { milestoneId: 3, milestoneName: '尾款', amount: 30000, paidOn: '2026-12-09', shareToken: 'tok3' },
  ]
  const origin = window.location.origin

  it('thanks the client once with the total and each period receipt link', () => {
    expect(batchReceiptMessage({ name: '王宅', clientName: '王先生' }, receipts)).toBe(
      [
        '王先生您好，「王宅」以下 2 期共 NT$ 180,000 已於 2026/12/9 收到：',
        '・工程款（第 2 期） NT$ 150,000，收據：',
        `${origin}/s/tok2`,
        '・尾款 NT$ 30,000，收據：',
        `${origin}/s/tok3`,
        '謝謝您！',
      ].join('\n'),
    )
  })

  it('leaves out the date when the periods were paid on different days', () => {
    const text = batchReceiptMessage({ name: '王宅', clientName: '' }, [receipts[0], { ...receipts[1], paidOn: '2026-12-10' }])
    expect(text.startsWith('您好，「王宅」以下 2 期共 NT$ 180,000 都已收到：')).toBe(true)
  })
})

describe('paymentDueText', () => {
  it('asks to pay by the due date while requested', () => {
    expect(paymentDueText({ status: 'requested', dueOn: '2026-12-18' })).toBe('請於 12/18（五）前付款')
  })

  it('stays polite once overdue', () => {
    expect(paymentDueText({ status: 'overdue', dueOn: '2026-12-18' })).toBe('付款期限為 12/18（五），若已匯款請按「我已匯款」告訴設計師，謝謝您')
  })

  it('says nothing once paid or without a due date', () => {
    expect(paymentDueText({ status: 'paid', dueOn: '2026-12-18' })).toBe('')
    expect(paymentDueText({ status: 'requested' })).toBe('')
  })
})

describe('installmentLabel', () => {
  it('says which contract the installment belongs to and falls back to its name', () => {
    expect(installmentLabel({ name: '簽約', label: '設計費（簽約）' })).toBe('設計費（簽約）')
    expect(installmentLabel({ name: '開工款' })).toBe('開工款')
  })

  it('tells two installments with the same name apart in one LINE message', () => {
    const lines = [
      { name: '簽約', label: '工程款（簽約）', amount: 195300, dueOn: '2026-12-29', shareToken: 'a' },
      { name: '簽約', label: '設計費（簽約）', amount: 31500, dueOn: '2026-12-29', shareToken: 'b' },
    ]
    const text = combinedPaymentMessage({ name: '王宅', clientName: '王小姐' }, lines)
    expect(text).toContain('・工程款（簽約） NT$ 195,300，')
    expect(text).toContain('・設計費（簽約） NT$ 31,500，')
  })
})

describe('partial payments', () => {
  const partial: PaymentMilestone = {
    ...milestone,
    amount: 34920,
    paidAmount: 30000,
    status: 'partial',
    dueOn: '2026-12-08',
    payments: [{ id: 1, paidOn: '2026-12-03', amount: 30000, receiptNo: 'AB-1' }],
  }

  it('shows how much is still owed', () => {
    expect(paymentShortfall(partial)).toBe(4920)
    expect(paymentBalanceText(partial)).toBe('已收 NT$ 30,000，尚差 NT$ 4,920')
    expect(paymentBalanceText({ ...partial, status: 'overdue' })).toBe('已收 NT$ 30,000，尚差 NT$ 4,920')
    expect(paymentBalanceText(milestone)).toBe('')
  })

  it('is partly paid only while something is still owed', () => {
    expect(partlyPaid(partial)).toBe(true)
    expect(partlyPaid({ ...partial, status: 'overdue' })).toBe(true)
    expect(partlyPaid({ ...partial, status: 'requested', paidAmount: 0 })).toBe(false)
    expect(partlyPaid({ ...partial, status: 'paid', waivedAmount: 4920 } as PaymentMilestone)).toBe(false)
  })

  it('offers the surplus against the next unpaid installment only when one remains', () => {
    const overpaid = { amount: 30000, paidAmount: 35000, status: 'paid' as const }
    const later = [{ name: '中期款', status: 'paid' as const }, { name: '尾款', status: 'requested' as const }]
    expect(overpaymentOffsetHint(overpaid, later)).toBe('多收的 NT$ 5,000 可抵下一期「尾款」；請款金額不會自動扣，請先跟業主說好。')
    expect(overpaymentOffsetHint(overpaid, later.slice(0, 1))).toBe('')
    expect(overpaymentOffsetHint({ ...overpaid, paidAmount: 30000 }, later)).toBe('')
    expect(overpaymentOffsetHint(partial, later)).toBe('')
  })

  it('notes overpayment and waived shortfalls once closed', () => {
    expect(paymentShortfall({ ...partial, status: 'paid' })).toBe(0)
    expect(paymentBalanceText({ ...partial, status: 'paid', paidAmount: 35000 })).toBe('溢收 NT$ 80')
    expect(paymentBalanceText({ ...partial, status: 'paid', waivedAmount: 4920 })).toBe('差額 NT$ 4,920 已折讓不再收')
    expect(paymentBalanceText({ ...partial, status: 'paid', paidAmount: 34920 })).toBe('')
  })

  it('thanks the client and asks for the rest', () => {
    expect(paymentMessage({ name: '王宅', clientName: '' }, partial)).toBe(
      '您好，「王宅」工程款（第 2 期） NT$ 34,920 已收到 NT$ 30,000，謝謝您！尚待付款 NT$ 4,920，請於 12/8（二）前付款，明細請看連結：',
    )
    expect(paymentMessage({ name: '王宅', clientName: '' }, { ...partial, status: 'overdue' })).toBe(
      '您好，「王宅」工程款（第 2 期） NT$ 34,920 已收到 NT$ 30,000，謝謝您！尚待付款 NT$ 4,920（付款期限 12/8（二）），方便的話再麻煩安排，明細請看連結：',
    )
  })

  it('writes the receipt for the latest payment and the remaining amount', () => {
    expect(receiptMessage({ name: '王宅', clientName: '' }, partial)).toBe(
      '您好，「王宅」工程款（第 2 期） NT$ 30,000 已於 2026/12/3 收到，謝謝您！本期尚待付款 NT$ 4,920，收款收據（發票／收據號碼 AB-1）請看連結：',
    )
  })
})

describe('transfer reports', () => {
  const report = { id: 1, amount: 30000, transferredOn: '2026-12-10', accountLast5: '12345', note: '', reportedBy: '陳先生', reportedAt: '2026-12-10T16:30:00Z' }

  it('tells the client how much they reported and that it waits for the designer', () => {
    expect(transferPendingText(30000)).toBe('已回報匯款 NT$ 30,000，等待設計師確認')
    expect(transferPendingText(undefined)).toBe('已回報匯款，等待設計師確認')
  })

  it('summarises the report for the designer with the last five digits', () => {
    expect(transferReportSummary(report)).toBe('陳先生 12/11 回報已匯款 NT$ 30,000（末五碼 12345）')
    expect(transferReportSummary({ ...report, accountLast5: '' })).toBe('陳先生 12/11 回報已匯款 NT$ 30,000')
  })

  it('groups pending reports from one settlement submission across payments', () => {
    const batches = transferBatches([
      { name: '尾款', label: '設計費（尾款）', status: 'requested', transferReports: [{ ...report, id: 5, amount: 10000, batchId: 5 }] },
      { name: '第 3 期', status: 'partial', transferReports: [{ ...report, id: 6, amount: 20000, batchId: 5 }, { ...report, id: 7 }] },
      { name: '第 4 期', status: 'requested', transferReports: [{ ...report, id: 8, batchId: 8 }] },
      { name: '第 5 期', status: 'paid', transferReports: [{ ...report, id: 9, batchId: 8 }] },
    ])
    expect(batches).toHaveLength(1)
    expect(batches[0].batchId).toBe(5)
    expect(batches[0].total).toBe(30000)
    expect(batches[0].parts.map((p) => [p.milestoneName, p.report.amount])).toEqual([
      ['設計費（尾款）', 10000],
      ['第 3 期', 20000],
    ])
  })

  it('suggests what is left after earlier reports, or the whole shortfall', () => {
    const milestone = { amount: 50000, paidAmount: 0, status: 'requested' as const }
    expect(suggestedTransferAmount({ ...milestone, transferReports: [] })).toBe(50000)
    expect(suggestedTransferAmount({ ...milestone, transferReports: [report] })).toBe(20000)
    expect(suggestedTransferAmount({ ...milestone, transferReports: [{ ...report, amount: 50000 }] })).toBe(50000)
  })
})

describe('paymentMethodText', () => {
  it('names the method and adds the account last 5 digits only when given', () => {
    expect(paymentMethodText({ method: 'transfer', accountLast5: '12345' })).toBe('匯款（末五碼 12345）')
    expect(paymentMethodText({ method: 'transfer' })).toBe('匯款')
    expect(paymentMethodText({ method: 'check' })).toBe('支票')
    expect(paymentMethodText({ method: '' })).toBe('')
    expect(paymentMethodText({})).toBe('')
  })
})

describe('paymentMethodLabel', () => {
  it('names unrecorded payments for subtotals', () => {
    expect(paymentMethodLabel('cash')).toBe('現金')
    expect(paymentMethodLabel('')).toBe('未記錄')
    expect(paymentMethodLabel(undefined)).toBe('未記錄')
  })
})

describe('dismissed transfer report texts', () => {
  const report = { amount: 30000, transferredOn: '2026-12-09', reportedAt: '2026-12-09T17:00:00Z', reason: '尚未收到這筆款項', dismissedAt: '2026-12-11T02:00:00Z' }

  it('tells the client why the report was removed', () => {
    expect(dismissedReportNotice(report)).toBe('設計師尚未確認您 12/10 回報的 NT$ 30,000：尚未收到這筆款項。如已匯款，請按「重新回報」並附上轉帳截圖')
    expect(dismissedReportNotice({ ...report, reason: '' })).toBe('設計師尚未確認您 12/10 回報的 NT$ 30,000。如已匯款，請按「重新回報」並附上轉帳截圖')
    expect(dismissedReportBrief(report)).toBe('設計師尚未確認您 12/10 回報的 NT$ 30,000：尚未收到這筆款項')
    expect(dismissedReportBrief({ ...report, reason: '' })).toBe('設計師尚未確認您 12/10 回報的 NT$ 30,000')
  })

  it('drafts a LINE message for the designer', () => {
    expect(dismissedReportMessage({ name: '信義王宅', clientName: '王先生' }, { name: '第 2 期', label: '工程款（第 2 期）' }, report)).toBe(
      '王先生您好，「信義王宅」工程款（第 2 期）您 12/10 回報的匯款 NT$ 30,000，我這邊還沒辦法確認：尚未收到這筆款項。如果已經匯款，麻煩回傳轉帳明細或帳號末五碼給我，謝謝您！付款資訊請看連結：',
    )
  })
})

describe('paymentDeleteEffects', () => {
  it('explains how deleting a payment changes the milestone', () => {
    expect(paymentDeleteEffects({ amount: 100000, paidAmount: 100000 }, { amount: 60000 })[0]).toBe(
      '這期已收從 NT$ 100,000 變成 NT$ 40,000；這期變回「部分收款」，尚差 NT$ 60,000',
    )
    expect(paymentDeleteEffects({ amount: 100000, paidAmount: 40000 }, { amount: 40000 })[0]).toContain('變回「已請款」')
    expect(paymentDeleteEffects({ amount: 100000, paidAmount: 110000 }, { amount: 10000 })[0]).toContain('這期仍然收清')
    expect(paymentDeleteEffects({ amount: 100000, paidAmount: 99000, waivedAmount: 1000 }, { amount: 99000 })).toContain('原本的折讓 NT$ 1,000 會一併取消')
    expect(paymentDeleteEffects({ amount: 100000, paidAmount: 40000 }, { amount: 40000 }).join()).not.toContain('折讓')
  })
})

describe('overdue payment nudges', () => {
  const overdue: Receivable = {
    milestoneId: 7,
    caseId: 3,
    caseName: '信義林宅',
    clientName: '林小姐',
    name: '工程款（第 2 期）',
    amount: 120000,
    paidAmount: 0,
    requestedAt: '2026-12-01T02:00:00Z',
    daysOutstanding: 12,
    status: 'overdue',
    dueOn: '2026-12-08',
    daysOverdue: 5,
    remindCount: 0,
    lastRemindedAt: null,
    shareToken: 'tok123',
  }
  const studio = { bankName: '台灣銀行 004', bankAccount: '123-456-789', accountName: '木與光設計' }

  it('writes a gentle first reminder with amount, due date, bank account and link', () => {
    const text = overdueNudgeMessage(overdue, studio)
    expect(text).toContain('林小姐您好，打擾了～「信義林宅」工程款（第 2 期） NT$ 120,000，原訂付款期限 12/8（二）')
    expect(text).toContain('如果已經匯款，請忽略這則訊息')
    expect(text).toContain('\n匯款帳號：台灣銀行 004 123-456-789（戶名 木與光設計）')
    expect(text.endsWith(`付款明細請看連結：\n${window.location.origin}/s/tok123`)).toBe(true)
    expect(text).not.toContain('超過')
  })

  it('thanks for the partial payment and asks only for the shortfall', () => {
    const text = overdueNudgeMessage({ ...overdue, amount: 40000, paidAmount: 80000 }, null)
    expect(text).toContain('已收到 NT$ 80,000，謝謝您！本期尚差 NT$ 40,000')
    expect(text).not.toContain('匯款帳號')
  })

  it('is firmer but still polite once reminded before', () => {
    const text = overdueNudgeMessage({ ...overdue, remindCount: 1, paidAmount: 30000, amount: 90000 }, { ...studio, accountName: '' })
    expect(text).toContain('再跟您確認一下「信義林宅」工程款（第 2 期）（已收 NT$ 30,000）尚待付款 NT$ 90,000，原訂付款期限 12/8（二），目前已超過 5 天')
    expect(text).toContain('謝謝您')
    expect(text).toContain('\n匯款帳號：台灣銀行 004 123-456-789\n')
  })

  it('describes the last reminder', () => {
    expect(remindedText(overdue)).toBe('還沒傳過催款訊息')
    expect(remindedText({ lastRemindedAt: '2026-12-10T01:05:00Z', remindCount: 1 })).toBe('上次提醒 12/10 09:05')
    expect(remindedText({ lastRemindedAt: '2026-12-10T01:05:00Z', remindCount: 3 })).toBe('上次提醒 12/10 09:05，共 3 次')
  })
})

describe('combinedPaymentMessage', () => {
  it('lists each installment with its amount, due date and own link plus the total', () => {
    const origin = window.location.origin
    const message = combinedPaymentMessage({ name: '王宅', clientName: '王小姐' }, [
      { name: '第 2 期', label: '工程款（第 2 期）', amount: 300000, dueOn: '2026-12-26', shareToken: 'two' },
      { name: '木作完工', label: '工程款（木作完工）', amount: 250000, dueOn: undefined, shareToken: 'three' },
    ])
    expect(message).toBe(
      [
        '王小姐您好，「王宅」以下 2 期一起請款，共 NT$ 550,000：',
        '・工程款（第 2 期） NT$ 300,000，請於 12/26（六）前付款，明細：',
        `${origin}/s/two`,
        '・工程款（木作完工） NT$ 250,000，明細：',
        `${origin}/s/three`,
        '可以一次匯總額，在其中一期的連結按「我已匯款」回報一次就好；分開付就每期各自回報，謝謝您！',
      ].join('\n'),
    )
  })

  it('adds up installments as integers', () => {
    expect(combinedPaymentTotal([{ amount: 1 }, { amount: 299999 }])).toBe(300000)
  })
})

describe('billingByCase', () => {
  it('groups installments by case in first-seen order', () => {
    const groups = billingByCase([
      { caseId: 2, id: 'a' },
      { caseId: 1, id: 'b' },
      { caseId: 2, id: 'c' },
    ])
    expect(groups.map((g) => [g.caseId, g.items.map((i) => i.id).join('')])).toEqual([
      [2, 'ac'],
      [1, 'b'],
    ])
  })
})

describe('combinedReminderMessage', () => {
  const origin = window.location.origin
  const today = '2026-12-19'
  const base = { paidAmount: 0, dueOn: undefined, requestedAt: '2026-12-18T02:00:00Z' }

  it('reads as a friendly notice, earliest deadline first, when nothing is overdue', () => {
    const message = combinedReminderMessage({ name: '王宅', clientName: '王小姐' }, [
      { ...base, name: '木作完工', label: '工程款（木作完工）', amount: 250000, status: 'requested', dueOn: '2026-12-30', shareToken: 'three' },
      { ...base, name: '第 2 期', label: '工程款（第 2 期）', amount: 300000, paidAmount: 100000, status: 'partial', dueOn: '2026-12-26', shareToken: 'two' },
    ], today)
    expect(message).toBe(
      [
        '王小姐您好，「王宅」提醒您以下 2 期款項，共 NT$ 450,000，期限如下：',
        '・工程款（第 2 期） NT$ 200,000，請於 12/26（六）前付款，明細：',
        `${origin}/s/two`,
        '・工程款（木作完工） NT$ 250,000，請於 12/30（三）前付款，明細：',
        `${origin}/s/three`,
        '可以一次匯總額，在其中一期的連結按「我已匯款」回報一次就好，謝謝您！',
      ].join('\n'),
    )
  })

  it('asks for confirmation on every line when all are overdue', () => {
    const message = combinedReminderMessage({ name: '王宅', clientName: '王小姐' }, [
      { ...base, name: '第 2 期', label: '工程款（第 2 期）', amount: 300000, status: 'overdue', dueOn: '2026-12-10', shareToken: 'two' },
      { ...base, name: '第 3 期', label: '工程款（第 3 期）', amount: 100000, status: 'overdue', dueOn: '2026-12-12', shareToken: 'three' },
    ], today)
    expect(message).toContain('王小姐您好，「王宅」以下 2 期款項還沒收到，共 NT$ 400,000，想跟您確認一下：')
    expect(message).toContain('・工程款（第 2 期） NT$ 300,000（付款期限 12/10（四）），明細：')
    expect(message).not.toContain('請於')
    expect(message).toContain('方便的話再麻煩安排')
  })

  it('uses per-line wording for a mixed list and treats a stale request without a deadline as overdue', () => {
    const message = combinedReminderMessage({ name: '王宅', clientName: '王小姐' }, [
      { ...base, name: '第 3 期', label: '工程款（第 3 期）', amount: 100000, status: 'requested', dueOn: '2026-12-28', shareToken: 'three' },
      { ...base, name: '第 2 期', label: '工程款（第 2 期）', amount: 300000, status: 'requested', requestedAt: '2026-12-10T02:00:00Z', shareToken: 'two' },
    ], today)
    const lines = message.split('\n')
    expect(lines[0]).toBe('王小姐您好，「王宅」提醒您以下 2 期款項，共 NT$ 400,000：')
    expect(lines[1]).toBe('・工程款（第 3 期） NT$ 100,000，請於 12/28（一）前付款，明細：')
    expect(lines[3]).toBe('・工程款（第 2 期） NT$ 300,000，還沒收到，想跟您確認，明細：')
  })

  it('keeps only requested, partial and overdue installments that have a link', () => {
    const rows = [
      { status: 'requested' as const, shareToken: 'a' },
      { status: 'pending' as const, shareToken: '' },
      { status: 'paid' as const, shareToken: 'b' },
      { status: 'overdue' as const, shareToken: 'c' },
      { status: 'partial' as const, shareToken: '' },
    ]
    expect(unpaidRequested(rows).map((r) => r.shareToken)).toEqual(['a', 'c'])
  })
})

describe('newestPayment', () => {
  it('is the one recorded last, whatever day it was paid', () => {
    const payment = (id: number, paidOn: string) => ({ id, paidOn, amount: 1, receiptNo: '' })
    expect(newestPayment({ payments: [payment(9, '2026-12-01'), payment(4, '2026-12-20')] })?.id).toBe(9)
    expect(newestPayment({})).toBeUndefined()
  })
})

describe('readPayment', () => {
  const typed = { amount: '12,000', paidOn: '2026-12-20', receiptNo: '', method: 'transfer' as const, accountLast5: '' }
  it('reads an amount and refuses what the server would refuse', () => {
    expect(readPayment(typed)).toEqual({ input: { paidAmount: 12000, paidOn: '2026-12-20', receiptNo: '', method: 'transfer', accountLast5: '' } })
    expect(readPayment({ ...typed, amount: '0' })).toHaveProperty('error')
    expect(readPayment({ ...typed, accountLast5: '123' })).toEqual({ error: '帳號末五碼要填 5 個數字，或留空' })
    expect(readPayment({ ...typed, method: 'cash', accountLast5: '123' })).toHaveProperty('input.accountLast5', '')
  })
})
