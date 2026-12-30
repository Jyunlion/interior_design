import { describe, expect, it } from 'vitest'
import type { Expense, Payable } from '../api/types.ts'
import { expectedMargin, acceptedCaseMargins, acceptedCaseTotals, costVariance, duePayableText, duePayables, expensePayable, marginRow, namesakeText, paidBatches, paidBatchOf, payableMessage, payablesByPayee, paymentNotice, totalsByPayee, validPaidOn } from './expenses.ts'
import { grossMargin } from './profitDrop.ts'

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

describe('grossMargin', () => {
  it('rounds the margin to one decimal', () => {
    expect(grossMargin(300000, 200000)).toEqual({ amount: 100000, percent: 33.3 })
  })

  it('has no percentage before there is a contract', () => {
    expect(grossMargin(0, 5000)).toEqual({ amount: -5000, percent: null })
  })

  it('compares estimated cost with spending per trade, flagging overruns only when every item has a cost', () => {
    const trade = (name: string, estimatedCost: number, spent: number, missingCost = 0) => ({ trade: name, spent, estimatedCost, missingCost })
    const variance = costVariance([trade('水電', 100000, 120000), trade('木作', 90000, 95000, 1), trade('油漆', 0, 30000)])
    expect(variance.rows.map((r) => [r.trade, r.difference, r.over])).toEqual([
      ['水電', 20000, true],
      ['木作', 5000, false],
      ['油漆', 30000, true],
    ])
    expect(variance.total).toEqual({ trade: '合計', estimatedCost: 190000, spent: 245000, difference: 55000, missingCost: 1, over: false, waiting: false })
  })

  it('does not call a trade that has no spending yet, or a claim still waiting, a saving', () => {
    const { rows, total } = costVariance([
      { trade: '泥作', estimatedCost: 36000, spent: 0, missingCost: 0 },
      { trade: '水電', estimatedCost: 91000, spent: 1850, missingCost: 0, pendingClaims: 89150, agreedLeft: 0 },
      { trade: '油漆', estimatedCost: 30000, spent: 28000, missingCost: 0, pendingClaims: 0, agreedLeft: 0 },
    ])
    expect(rows.map((r) => [r.trade, r.waiting])).toEqual([['泥作', true], ['水電', true], ['油漆', false]])
    expect(total.waiting).toBe(true)
  })

  it('works out estimated and actual margins for accepted cases and their totals', () => {
    const accepted = (caseId: number, estimatedCost: number, expenseTotal: number, missingCostItems = 0) => ({ caseId, caseName: '', acceptedOn: '2026-11-10', contractTotal: 100000, estimatedCost, missingCostItems, expenseTotal })
    expect(acceptedCaseMargins(accepted(1, 60000, 70000))).toMatchObject({ estimate: { amount: 40000, percent: 40, atMost: false }, actual: { amount: 30000, percent: 30 }, complete: true, overCost: true })
    expect(acceptedCaseMargins(accepted(1, 60000, 70000, 1)).overCost).toBe(false)
    expect(acceptedCaseMargins(accepted(1, 0, 70000)).estimate).toBeNull()
    expect(acceptedCaseTotals([accepted(1, 60000, 50000), accepted(2, 70000, 80000)])).toMatchObject({ contractTotal: 200000, estimatedCost: 130000, expenseTotal: 130000, estimate: { amount: 70000, percent: 35 }, overCost: false, uncostedCases: 0 })
    expect(acceptedCaseTotals([accepted(1, 60000, 90000), accepted(2, 0, 10000)])).toMatchObject({ estimate: null, overCost: false, uncostedCases: 1, actual: { amount: 100000, percent: 50 } })
    expect(acceptedCaseMargins({ ...accepted(1, 60000, 70000), contractTotal: 105000, contractTax: 5000 }).actual).toEqual({ amount: 30000, percent: 30 })
    const taxed = acceptedCaseMargins({ ...accepted(1, 60000, 70000), contractTotal: 105000, contractTax: 5000, finishedCost: 80000 })
    expect(105000 - taxed.quotedDeductions.reduce((sum, { amount }) => sum + amount, 0)).toBe(taxed.estimate?.amount)
    expect(taxed.actualDeductions).toEqual([{ name: '營業稅', amount: 5000 }, { name: '支出', amount: 70000 }, { name: '還沒記的支出', amount: 10000 }])
    expect(105000 - taxed.actualDeductions.reduce((sum, { amount }) => sum + amount, 0)).toBe(taxed.actual.amount)
    const unfinished = { ...accepted(2, 70000, 20000), finishedCost: 70000, costsIncomplete: true }
    expect(acceptedCaseMargins(unfinished)).toMatchObject({ actual: { amount: 30000, percent: null }, complete: false })
    expect(acceptedCaseTotals([accepted(1, 60000, 50000), unfinished])).toMatchObject({ expenseTotal: 70000, actual: { amount: 80000, percent: null }, complete: false })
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

  it('keeps two people of one name apart, and says which one is which', () => {
    const person = (phone: string) => ({ key: `name:陳師傅@${phone}`, name: '陳師傅', namesakes: true })
    const lin = { ...paid(1, '陳師傅', '林宅', 12000, '2026-12-01', '2026-12-11'), person: person('0911') }
    const chen = { ...paid(2, '陳師傅', '陳宅', 500, '2026-12-01', '2026-12-11'), person: person('0911') }
    const wang = { ...paid(3, '陳師傅', '王宅', 9000, '2026-12-01', '2026-12-11'), person: person('0922') }
    for (const groups of [payablesByPayee([lin, wang, chen]), paidBatches([lin, wang, chen])]) {
      expect(groups.map((group) => [group.payee, group.total, namesakeText(group)])).toEqual([
        ['陳師傅', 12500, '不只一位叫陳師傅，這是林宅・水電等 2 處的那位'],
        ['陳師傅', 9000, '不只一位叫陳師傅，這是王宅・水電的那位'],
      ])
    }
  })

  it('puts a listed crew paid under an alias in one group with their own name', () => {
    const person = { key: 'crew:4', name: '陳大明' }
    const groups = payablesByPayee([{ ...paid(1, '阿明', '林宅', 1000, '2026-12-01', ''), person }, { ...paid(2, '陳大明', '王宅', 2000, '2026-12-01', ''), person }])
    expect(groups.map((group) => [group.payee, group.total, namesakeText(group)])).toEqual([['陳大明', 3000, '']])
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

describe('expectedMargin', () => {
  it('marks the margin as at most when some costs are unknown', () => {
    expect(expectedMargin(100000, 60000, false)).toEqual({ amount: 40000, percent: 40, atMost: false })
    expect(expectedMargin(100000, 60000, true)).toEqual({ amount: 40000, percent: 40, atMost: true })
  })

  it('gives no margin without known costs, or when only savings are known', () => {
    expect(expectedMargin(100000, 0, true)).toBeNull()
    expect(expectedMargin(100000, -20000, true)).toBeNull()
    expect(expectedMargin(-3000, -2000, false)).toEqual({ amount: -1000, percent: null, atMost: false })
  })
})

describe('marginRow', () => {
  const margin = { caseId: 1, caseName: '王宅', contractTotal: 315000, contractTax: 15000, expenseTotal: 60000, estimatedCost: 90000, expectedCost: 120000, unknownTrades: 0, completed: false }

  it('fits what the expected margin still misses into a few words', () => {
    expect(marginRow(margin)).toEqual({ note: '預估毛利', figure: { amount: 180000, percent: 60, atMost: false } })
    expect(marginRow({ ...margin, materialTrades: ['水電', '木作'], atMost: true })).toEqual({ note: '預估毛利・材料費未齊', figure: { amount: 180000, percent: 60, atMost: true } })
    expect(marginRow({ ...margin, unknownTrades: 2, materialTrades: ['水電'], atMost: true }).note).toBe('預估毛利・少算 2 個工種')
  })

  it('compares the actual margin with the quoted one once the case is accepted', () => {
    const done = { ...margin, completed: true, expenseTotal: 150000 }
    expect(marginRow(done)).toEqual({ note: '實際毛利・報價 70%', figure: { amount: 150000, percent: 50, atMost: false } })
    expect(marginRow({ ...done, missingCostItems: 1 }).note).toBe('實際毛利・報價最多 70%')
    expect(marginRow({ ...done, materialTrades: ['水電'] }).note).toBe('實際毛利・材料費未齊')
    expect(marginRow({ ...done, finishedCost: 210000, unrecordedTrades: ['泥作'], atMost: true })).toEqual({ note: '支出還沒記齊', figure: { amount: 90000, percent: null, atMost: false } })
  })
})
