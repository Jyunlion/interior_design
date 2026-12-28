import { describe, expect, it } from 'vitest'
import { laborReceiptsOf, maxWork, netPaid, workText } from './laborReceipts.ts'

describe('labor receipts of what a crew was paid', () => {
  it('gathers payments by receipt, and the ones without a receipt by payment day', () => {
    const open = { id: 0, returned: false }
    const paid = [
      { expenseId: 1, paidOn: '2026-11-25', amount: 30000, laborReceipt: { id: 7, returned: true } },
      { expenseId: 2, paidOn: '2026-11-25', amount: 6000, laborReceipt: { id: 7, returned: true } },
      { expenseId: 3, paidOn: '2026-11-25', amount: 500, laborReceipt: open },
      { expenseId: 4, paidOn: '2026-12-02', amount: 8000, laborReceipt: open },
      { expenseId: 5, paidOn: '2026-12-02', amount: 2000, laborReceipt: open },
      { expenseId: 6, paidOn: '2026-12-02', amount: 9999 },
    ]
    expect(laborReceiptsOf(paid)).toEqual({
      made: [{ id: 7, returned: true, paidOn: '2026-11-25', total: 36000, count: 2 }],
      missing: [
        { expenseId: 3, paidOn: '2026-11-25', total: 500, count: 1 },
        { expenseId: 4, paidOn: '2026-12-02', total: 10000, count: 2 },
      ],
    })
  })

  it('writes the case and the work, and stays within what the server takes', () => {
    expect(workText({ caseName: '林宅', trade: '水電', note: ' 配管\n二期 ' })).toBe('林宅・水電・配管 二期')
    expect(workText({ caseName: '林宅', trade: '', note: '' })).toBe('林宅')
    expect([...workText({ caseName: '林宅', trade: '水電', note: '長'.repeat(300) })]).toHaveLength(maxWork)
  })

  it('knows the net amount only when both deductions are filled in', () => {
    expect(netPaid(30000, null, null)).toBeNull()
    expect(netPaid(30000, 3000, null)).toBeNull()
    expect(netPaid(30000, 3000, 633)).toBe(26367)
    expect(netPaid(30000, 0, 0)).toBe(30000)
  })
})
