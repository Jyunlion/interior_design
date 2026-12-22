import { describe, expect, it } from 'vitest'
import type { MaterialOrder } from '../api/types.ts'
import {
  materialOrderAlertCount,
  materialOrderCanExpense,
  materialOrderExpenseDraft,
  materialOrderDatesLine,
  materialOrdersWarningSummary,
  materialOrderUrgency,
  materialOrderVendors,
  materialOrderWarningLines,
  selectionOrderItem,
  vendorBatchMessage,
  vendorDeliveryMessage,
} from './materialOrders.ts'

const order: MaterialOrder = {
  id: 1,
  caseId: 7,
  item: '霧面灰地磚',
  vendor: '大同建材',
  note: '40 箱',
  trade: '泥作',
  orderedOn: '2026-12-15',
  expectedOn: '2026-12-25',
  arrivedOn: '',
  crewStartsOn: '2026-12-23',
  warnings: ['late_for_crew'],
  expenseId: null,
  expenseAmount: 0,
  selectionId: null,
  createdAt: '2026-12-15T02:00:00Z',
}

const caseData = { name: '林宅', address: '台北市信義路 1 號' }

describe('materialOrders', () => {
  it('describes each warning', () => {
    expect(materialOrderWarningLines(order, '2026-12-19')).toEqual(['到貨晚於進場：泥作 12/23（三）進場'])
    expect(materialOrderWarningLines({ ...order, expectedOn: '2026-12-16', warnings: ['late_for_crew', 'overdue'] }, '2026-12-19')).toEqual([
      '逾期未到 3 天',
      '到貨晚於進場：泥作 12/23（三）進場',
    ])
    expect(materialOrderWarningLines({ ...order, warnings: [] }, '2026-12-19')).toEqual([])
  })

  it('summarises the dates on one line', () => {
    expect(materialOrderDatesLine(order)).toBe('12/15（二）下訂・預計 12/25（五）到・泥作用')
    expect(materialOrderDatesLine({ ...order, expectedOn: '', trade: '' })).toBe('12/15（二）下訂')
    expect(materialOrderDatesLine({ ...order, arrivedOn: '2026-12-20' })).toBe('12/20（日）到貨')
  })

  it('counts warnings for the section notice and the home row', () => {
    expect(materialOrdersWarningSummary([order, { warnings: ['overdue', 'late_for_crew'] }, { warnings: [] }])).toBe('1 項材料逾期未到、2 項到貨晚於師傅進場')
    expect(materialOrdersWarningSummary([{ warnings: [] }])).toBe('')
    expect(materialOrderAlertCount({ materialOrdersOverdue: 2, materialOrdersLate: 1 } as never)).toBe(3)
  })

  it('writes a LINE message asking the vendor about delivery', () => {
    expect(vendorDeliveryMessage(caseData, order)).toBe(
      [
        '大同建材您好，想確認「林宅」訂的 霧面灰地磚（40 箱） 預計到貨日。',
        '12/15（二）下訂，原本預計 12/25（五）到。泥作師傅 12/23（三）進場，麻煩幫忙確認能不能在那之前送到，謝謝！',
        '送貨地點：台北市信義路 1 號',
      ].join('\n'),
    )
    expect(vendorDeliveryMessage({ name: '林宅', address: '' }, { ...order, vendor: '', note: '', expectedOn: '', crewStartsOn: '' })).toBe(
      ['您好，想確認「林宅」訂的 霧面灰地磚 預計到貨日。', '12/15（二）下訂。麻煩回覆可以送到的日期，謝謝！'].join('\n'),
    )
  })

  it('prefills the item from a confirmed selection', () => {
    expect(selectionOrderItem({ item: '地磚', spec: ' 冠軍 60x60 霧面灰 ' })).toBe('地磚 冠軍 60x60 霧面灰')
    expect(selectionOrderItem({ item: '磚', spec: 'x'.repeat(120) })).toHaveLength(100)
  })

  it('ranks overdue before late for crew, then dated, then undated', () => {
    expect(materialOrderUrgency({ warnings: ['late_for_crew', 'overdue'], expectedOn: '2026-12-10' })).toBe('overdue')
    expect(materialOrderUrgency(order)).toBe('late_for_crew')
    expect(materialOrderUrgency({ warnings: [], expectedOn: '2026-12-30' })).toBe('dated')
    expect(materialOrderUrgency({ warnings: [], expectedOn: '' })).toBe('undated')
  })

  it('counts vendors, most orders first, skipping blanks', () => {
    expect(materialOrderVendors([{ vendor: '林木行' }, { vendor: ' 大同建材 ' }, { vendor: '' }, { vendor: '大同建材' }])).toEqual([
      { vendor: '大同建材', count: 2 },
      { vendor: '林木行', count: 1 },
    ])
  })

  it('offers an expense only for arrived orders without one', () => {
    expect(materialOrderCanExpense(order)).toBe(false)
    expect(materialOrderCanExpense({ ...order, arrivedOn: '2026-12-18' })).toBe(true)
    expect(materialOrderCanExpense({ ...order, arrivedOn: '2026-12-18', expenseId: 3 })).toBe(false)
  })

  it('drafts the expense from the vendor, item, note, trade and arrival day', () => {
    expect(materialOrderExpenseDraft({ ...order, arrivedOn: '2026-12-18' })).toEqual({
      spentOn: '2026-12-18',
      payee: '大同建材',
      trade: '泥作',
      amount: 0,
      note: '霧面灰地磚（40 箱）',
      paid: true,
      paidOn: '2026-12-18',
      photoIds: [],
      reimbursable: false,
      expectedPayOn: '',
      invoiceNo: '',
    })
    expect(materialOrderExpenseDraft({ ...order, note: '', arrivedOn: '2026-12-18' }).note).toBe('霧面灰地磚')
  })

  it('asks one vendor about every open order across cases', () => {
    const message = vendorBatchMessage('大同建材', [
      { ...order, caseName: '林宅' },
      { ...order, item: '壁磚', note: '', trade: '', expectedOn: '', crewStartsOn: '', caseName: '陳宅' },
    ])
    expect(message).toBe(
      [
        '大同建材您好，想確認下面這幾筆訂貨的到貨日：',
        '1. 林宅：霧面灰地磚（40 箱），12/15（二）下訂，原本預計 12/25（五）到，泥作師傅 12/23（三）進場',
        '2. 陳宅：壁磚，12/15（二）下訂，還沒有到貨日',
        '麻煩回覆各筆可以送到的日期，有師傅進場的請盡量在進場前送到，謝謝！',
      ].join('\n'),
    )
  })
})
