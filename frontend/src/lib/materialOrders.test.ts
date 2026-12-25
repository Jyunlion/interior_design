import { describe, expect, it } from 'vitest'
import type { MaterialOrder } from '../api/types.ts'
import {
  groupMaterialOrders,
  materialOrderAlert,
  materialOrderAlertCount,
  materialOrderCanExpense,
  materialOrderExpenseDraft,
  materialOrderDatesLine,
  materialOrderUrgency,
  materialOrderVendors,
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
  it.each([
    ['later than the crew', {}, '泥作 12/23（三）進場，晚 2 天到'],
    ['on the day the crew starts', { expectedOn: '2026-12-23', warnings: [] }, '泥作 12/23（三）進場，當天才到'],
    ['before the crew', { expectedOn: '2026-12-22', warnings: [] }, ''],
    ['past its day with the crew already there', { expectedOn: '2026-12-15', crewStartsOn: '2026-12-17', warnings: ['overdue'] }, '泥作 12/17（四）進場，已經晚 2 天'],
    ['past its day with the crew starting today', { expectedOn: '2026-12-16', crewStartsOn: '2026-12-19', warnings: ['overdue'] }, '泥作 12/19（六）進場，還沒到'],
    ['past its day with the crew still to come', { expectedOn: '2026-12-16', warnings: ['overdue'] }, '逾期未到 3 天，泥作 12/23（三）進場'],
    ['past its day without a crew', { expectedOn: '2026-12-16', trade: '', crewStartsOn: '', warnings: ['overdue'] }, '逾期未到 3 天'],
    ['without a day while the crew is there', { expectedOn: '', crewStartsOn: '2026-12-18', warnings: [] }, '泥作 12/18（五）進場，已經晚 1 天'],
    ['without a day before the crew', { expectedOn: '', warnings: [] }, ''],
    ['already arrived', { arrivedOn: '2026-12-24', warnings: [] }, ''],
  ] as [string, Partial<MaterialOrder>, string][])('says what an order %s holds up', (_, overrides, alert) => {
    expect(materialOrderAlert({ ...order, ...overrides }, '2026-12-19')).toBe(alert)
  })

  it('summarises the dates on one line', () => {
    expect(materialOrderDatesLine(order)).toBe('12/15（二）下訂・預計 12/25（五）到・泥作用')
    expect(materialOrderDatesLine({ ...order, expectedOn: '', trade: '' })).toBe('12/15（二）下訂')
    expect(materialOrderDatesLine({ ...order, arrivedOn: '2026-12-20' })).toBe('12/20（日）到貨')
  })

  it('counts warnings for the home row', () => {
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

  it('groups what holds up a crew first, then what needs an answer, then by week', () => {
    const open = (id: number, expectedOn: string, overrides: Partial<MaterialOrder> = {}): MaterialOrder => ({ ...order, id, expectedOn, crewStartsOn: '', warnings: [], ...overrides })
    const groups = groupMaterialOrders(
      [
        open(1, '2026-12-28'),
        open(2, '2026-12-27'),
        open(3, ''),
        open(4, '', { crewStartsOn: '2026-12-29' }),
        open(5, '2026-12-20'),
        open(6, '2026-12-21'),
        open(7, '2026-12-17', { warnings: ['overdue'] }),
        open(8, '2026-12-26', { crewStartsOn: '2026-12-24', warnings: ['late_for_crew'] }),
        open(9, '2026-12-23', { crewStartsOn: '2026-12-23' }),
        open(10, '2026-12-18', { crewStartsOn: '2026-12-18', warnings: ['overdue'] }),
      ],
      '2026-12-19',
    )
    expect(groups.map(({ urgency, orders }) => [urgency, ...orders.map(({ id }) => id)])).toEqual([
      ['holds_up_crew', 10, 9, 8],
      ['overdue', 7],
      ['undated', 4, 3],
      ['this_week', 5],
      ['next_week', 6, 2],
      ['later', 1],
    ])
  })

  it('counts Sunday as the last day of this week', () => {
    const sunday = { ...order, expectedOn: '2026-12-20', crewStartsOn: '', warnings: [] }
    expect(materialOrderUrgency(sunday, '2026-12-20')).toBe('this_week')
    expect(materialOrderUrgency({ ...sunday, expectedOn: '2026-12-21' }, '2026-12-20')).toBe('next_week')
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
