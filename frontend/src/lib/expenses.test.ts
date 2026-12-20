import { describe, expect, it } from 'vitest'
import type { ChangeOrder, Expense, LineItemView, Payable, Quote } from '../api/types.ts'
import { acceptedCaseMargins, acceptedCaseTotals, budgetByTrade, costVariance, duePayableText, duePayables, caseMargins, estimatedCost, expensePayable, grossMargin, paidBatches, paidBatchOf, payableMessage, payablesByPayee, paymentNotice, totalsByPayee, validPaidOn } from './expenses.ts'

function expense(id: number, payee: string, amount: number): Expense {
  return { id, caseId: 1, spentOn: '2026-12-01', payee, trade: '', amount, note: '', paid: true, paidOn: '2026-12-01', photoIds: [], reimbursable: false, expectedPayOn: '', invoiceNo: '', advanceId: null, createdAt: '' }
}

describe('totalsByPayee', () => {
  it('adds up what each payee received, biggest first', () => {
    const list = [expense(1, '阿明', 45000), expense(2, '冠軍建材', 60000), expense(3, '阿明', 30000)]
    expect(totalsByPayee(list)).toEqual([
      { payee: '阿明', total: 75000, count: 2 },
      { payee: '冠軍建材', total: 60000, count: 1 },
    ])
  })
})

describe('caseMargins', () => {
  it('estimates from quoted costs and keeps the current margin separate', () => {
    expect(caseMargins(300000, 150000, 60000, false)).toEqual({ estimate: { amount: 150000, percent: 50 }, current: { amount: 240000, percent: 80 }, completed: false })
  })

  it('has no estimate when the quote has no costs', () => {
    expect(caseMargins(300000, 0, 60000, true).estimate).toBeNull()
  })

  it('sums costs from the latest confirmed quote and approved change orders only', () => {
    const item = (amount: number, unitCost?: number) => ({ trade: '水電', amount, quantityMilli: 2000, unitCost }) as LineItemView
    const quotes = [
      { version: 1, status: 'confirmed', items: [item(100000, 99999)] },
      { version: 2, status: 'confirmed', items: [item(200000, 60000), item(50000)] },
    ] as Quote[]
    const orders = [
      { status: 'approved', items: [item(40000, 10000)] },
      { status: 'sent', items: [item(40000, 10000)] },
    ] as ChangeOrder[]
    expect(estimatedCost(quotes, orders)).toEqual({ cost: 140000, missingCost: 1 })
  })
})

describe('grossMargin', () => {
  it('rounds the margin to one decimal', () => {
    expect(grossMargin(300000, 200000)).toEqual({ amount: 100000, percent: 33.3 })
  })

  it('has no percentage before there is a contract', () => {
    expect(grossMargin(0, 5000)).toEqual({ amount: -5000, percent: null })
  })

  it('compares quoted amounts with spending per trade in site order', () => {
    const item = (trade: string, amount: number) => ({ trade, amount }) as LineItemView
    const quotes = [
      { version: 1, status: 'confirmed', items: [item('水電', 999999)] },
      { version: 2, status: 'confirmed', items: [item('水電', 100000), item('泥作', 200000), item(' ', 5000)] },
    ] as Quote[]
    const changeOrders = [
      { status: 'approved', items: [item('水電', 20000), item('泥作', -50000)] },
      { status: 'sent', items: [item('木作', 80000)] },
    ] as ChangeOrder[]
    const expenses = [
      { ...expense(1, '阿明', 90000), trade: '水電' },
      { ...expense(2, '阿明', 40000), trade: '水電工程 ' },
      { ...expense(3, '油漆行', 30000), trade: '油漆' },
      { ...expense(4, '雜支', 1000), trade: '' },
    ]
    expect(budgetByTrade(quotes, changeOrders, expenses)).toEqual([
      { trade: '水電', budget: 120000, spent: 130000, remaining: -10000, estimatedCost: 0, missingCost: 2 },
      { trade: '泥作', budget: 150000, spent: 0, remaining: 150000, estimatedCost: 0, missingCost: 1 },
      { trade: '油漆', budget: 0, spent: 30000, remaining: -30000, estimatedCost: 0, missingCost: 0 },
      { trade: '未分工種', budget: 5000, spent: 1000, remaining: 4000, estimatedCost: 0, missingCost: 1 },
    ])
    expect(budgetByTrade([], changeOrders, expenses)).toEqual([])
  })

  it('adds up the estimated cost per trade from quote and approved change order costs', () => {
    const item = (trade: string, quantityMilli: number, unitPrice: number, unitCost: number) =>
      ({ trade, quantityMilli, unitPrice, unitCost, amount: Math.round((quantityMilli * unitPrice) / 1000) }) as LineItemView
    const quotes = [{ version: 1, status: 'confirmed', items: [item('泥作', 10000, 4500, 3500), item('泥作', 1000, 2000, 0)] }] as Quote[]
    const changeOrders = [{ status: 'approved', items: [item('泥作', -2000, 4500, 3500)] }] as ChangeOrder[]
    const expenses = [{ ...expense(1, '阿明', 30000), trade: '泥作' }]
    expect(budgetByTrade(quotes, changeOrders, expenses)).toEqual([
      { trade: '泥作', budget: 38000, spent: 30000, remaining: 8000, estimatedCost: 28000, missingCost: 1 },
    ])
  })

  it('compares estimated cost with spending per trade, flagging overruns only when every item has a cost', () => {
    const trade = (name: string, estimatedCost: number, spent: number, missingCost = 0) => ({ trade: name, budget: 0, spent, remaining: 0, estimatedCost, missingCost })
    const variance = costVariance([trade('水電', 100000, 120000), trade('木作', 90000, 95000, 1), trade('油漆', 0, 30000)])
    expect(variance.rows.map((r) => [r.trade, r.difference, r.over])).toEqual([
      ['水電', 20000, true],
      ['木作', 5000, false],
      ['油漆', 30000, true],
    ])
    expect(variance.total).toEqual({ trade: '合計', estimatedCost: 190000, spent: 245000, difference: 55000, missingCost: 1, over: false })
  })

  it('works out estimated and actual margins for accepted cases and their totals', () => {
    const accepted = (caseId: number, estimatedCost: number, expenseTotal: number, missingCostItems = 0) => ({ caseId, caseName: '', acceptedOn: '2026-11-10', contractTotal: 100000, estimatedCost, missingCostItems, expenseTotal })
    expect(acceptedCaseMargins(accepted(1, 60000, 70000))).toEqual({ estimate: { amount: 40000, percent: 40 }, actual: { amount: 30000, percent: 30 }, overCost: true })
    expect(acceptedCaseMargins(accepted(1, 60000, 70000, 1)).overCost).toBe(false)
    expect(acceptedCaseMargins(accepted(1, 0, 70000)).estimate).toBeNull()
    expect(acceptedCaseTotals([accepted(1, 60000, 50000), accepted(2, 70000, 80000)])).toMatchObject({ contractTotal: 200000, estimatedCost: 130000, expenseTotal: 130000, estimate: { amount: 70000, percent: 35 }, overCost: false, uncostedCases: 0 })
    expect(acceptedCaseTotals([accepted(1, 60000, 90000), accepted(2, 0, 10000)])).toMatchObject({ estimate: null, overCost: false, uncostedCases: 1, actual: { amount: 100000, percent: 50 } })
    expect(acceptedCaseMargins({ ...accepted(1, 60000, 70000), contractTotal: 105000, contractTax: 5000 }).actual).toEqual({ amount: 30000, percent: 30 })
    expect(acceptedCaseTotals([])).toMatchObject({ contractTotal: 0, estimate: null, actual: { amount: 0, percent: null } })
  })

  it('groups unpaid expenses per payee with a statement to send', () => {
    const payable = (expenseId: number, payee: string, caseName: string, amount: number): Payable => ({
      expenseId,
      caseId: 1,
      caseName,
      payee,
      trade: '水電',
      amount,
      spentOn: '2026-12-03',
      paidOn: '',
      note: '',
    })
    const groups = payablesByPayee([payable(1, '阿明', '王宅', 30000), payable(2, '建材行', '王宅', 10000), payable(3, '阿明', '林宅', 20000)])
    expect(groups.map((g) => [g.payee, g.total, g.items.length])).toEqual([
      ['阿明', 50000, 2],
      ['建材行', 10000, 1],
    ])
    expect(payableMessage(groups[0])).toBe(
      '阿明師傅您好，目前還沒付給您的款項整理如下：\n・王宅 水電 12/3（四） NT$ 30,000\n・林宅 水電 12/3（四） NT$ 20,000\n合計 NT$ 50,000，確認沒問題我再安排匯款，謝謝！',
    )
  })

  const paid = (expenseId: number, payee: string, caseName: string, amount: number, spentOn: string, paidOn: string): Payable => ({
    expenseId,
    caseId: expenseId,
    caseName,
    payee,
    trade: '水電',
    amount,
    spentOn,
    paidOn,
    note: '',
  })

  it('groups paid expenses into payouts per payee and day, newest first', () => {
    const batches = paidBatches([
      paid(1, '阿明', '王宅', 30000, '2026-12-01', '2026-12-11'),
      paid(2, '建材行', '王宅', 8000, '2026-12-02', '2026-12-11'),
      paid(3, '阿明', '林宅', 15000, '2026-12-05', '2026-12-11'),
      paid(4, '阿明', '王宅', 9000, '2026-11-20', '2026-11-25'),
    ])
    expect(batches.map((b) => [b.payee, b.paidOn, b.total, b.items.length])).toEqual([
      ['阿明', '2026-12-11', 45000, 2],
      ['建材行', '2026-12-11', 8000, 1],
      ['阿明', '2026-11-25', 9000, 1],
    ])
    expect(paymentNotice(batches[0])).toBe(
      '阿明師傅您好，以下款項已於 12/11 匯出，共 NT$ 45,000：\n・王宅 水電 NT$ 30,000（12/1）\n・林宅 水電 NT$ 15,000（12/5）\n請查收，謝謝！',
    )
  })

  it('caps a long payment notice and says how many items it covers', () => {
    const items = Array.from({ length: 10 }, (_, i) => paid(i + 1, '阿明', `案${i + 1}`, 1000, '2026-12-01', ''))
    const batch = paidBatchOf(items, '2026-12-11')
    expect(batch.total).toBe(10000)
    expect(batch.items.every((item) => item.paidOn === '2026-12-11')).toBe(true)
    const lines = paymentNotice(batch).split('\n')
    expect(lines).toHaveLength(11)
    expect(lines[0]).toBe('阿明師傅您好，以下款項已於 12/11 匯出，共 NT$ 10,000：')
    expect(lines[8]).toBe('・案8 水電 NT$ 1,000（12/1）')
    expect(lines[9]).toBe('…等 10 筆')
  })

  it('turns one case expense into a payable for the notice', () => {
    const payable = expensePayable('王宅', {
      id: 3,
      caseId: 7,
      spentOn: '2026-12-01',
      payee: '阿明',
      trade: '',
      amount: 5000,
      note: '',
      paid: true,
      paidOn: '2026-12-11',
      photoIds: [],
      reimbursable: false,
      expectedPayOn: '',
      invoiceNo: '',
      advanceId: null,
      createdAt: '2026-12-01T00:00:00Z',
    })
    expect(paymentNotice(paidBatchOf([payable], '2026-12-11'))).toBe('阿明師傅您好，以下款項已於 12/11 匯出，共 NT$ 5,000：\n・王宅 NT$ 5,000（12/1）\n請查收，謝謝！')
  })

  it('tells same-day lines apart by their note', () => {
    const item = (expenseId: number, note: string, amount: number): Payable => ({
      expenseId,
      caseId: 1,
      caseName: '林公館',
      payee: '阿明',
      trade: '水電',
      amount,
      spentOn: '2026-12-11',
      paidOn: '',
      note,
    })
    const dues = payablesByPayee([item(1, '廚房插座移位', 12000), item(2, '浴室抽風機管線重拉，另含主臥\n配電箱更換與測試', 8000)])[0]
    expect(payableMessage(dues)).toBe(
      '阿明師傅您好，目前還沒付給您的款項整理如下：\n・林公館 水電 廚房插座移位 12/11（五） NT$ 12,000\n・林公館 水電 浴室抽風機管線重拉，另含主臥 配電箱更換… 12/11（五） NT$ 8,000\n合計 NT$ 20,000，確認沒問題我再安排匯款，謝謝！',
    )
    expect(paymentNotice(paidBatchOf(dues.items, '2026-12-12'))).toBe(
      '阿明師傅您好，以下款項已於 12/12 匯出，共 NT$ 20,000：\n・林公館 水電 廚房插座移位 NT$ 12,000（12/11）\n・林公館 水電 浴室抽風機管線重拉，另含主臥 配電箱更換… NT$ 8,000（12/11）\n請查收，謝謝！',
    )
  })

  it('accepts paid dates up to today only', () => {
    expect(validPaidOn('2026-12-10', '2026-12-11')).toBe(true)
    expect(validPaidOn('2026-12-11', '2026-12-11')).toBe(true)
    expect(validPaidOn('2026-12-12', '2026-12-11')).toBe(false)
    expect(validPaidOn('', '2026-12-11')).toBe(false)
  })
})

describe('duePayables', () => {
  const payable = (expenseId: number, expectedPayOn: string, amount = 1000): Payable => ({
    expenseId, caseId: 1, caseName: '林宅', payee: '阿明', trade: '水電', amount, spentOn: '2026-12-01', paidOn: '', note: '', expectedPayOn, dueOn: expectedPayOn,
  })
  const claimPayable = (expenseId: number, claimRecordedOn: string, dueOn: string): Payable => ({ ...payable(expenseId, ''), claimRecordedOn, dueOn })

  it('keeps unpaid items due today or earlier, oldest first', () => {
    const due = duePayables([payable(1, '2026-12-15'), payable(2, ''), payable(3, '2026-12-16'), payable(4, '2026-12-10', 2500), claimPayable(5, '2026-12-05', '2026-12-12'), claimPayable(6, '2026-12-09', '2026-12-16')], '2026-12-15')
    expect(due.map((p) => p.expenseId)).toEqual([4, 5, 1])
  })

  it('says how many days past the expected pay date', () => {
    expect(duePayableText(payable(1, '2026-12-10'), '2026-12-15')).toBe('預計 12/10、已過 5 天')
    expect(duePayableText(payable(1, '2026-12-15'), '2026-12-15')).toBe('預計 12/15、就是今天')
  })

  it('says how long ago a crew claim without expected pay date was recorded', () => {
    expect(duePayableText(claimPayable(1, '2026-12-05', '2026-12-12'), '2026-12-15')).toBe('師傅請款記帳已 10 天、還沒付')
    expect(duePayableText({ ...claimPayable(1, '2026-12-05', '2026-12-20'), expectedPayOn: '2026-12-20' }, '2026-12-20')).toBe('預計 12/20、就是今天')
  })
})
