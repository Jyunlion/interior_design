import { describe, expect, it } from 'vitest'
import { refundedLine } from './refundLines.ts'

describe('refundedLine', () => {
  it('says how much was refunded, when and to which account', () => {
    expect(refundedLine({ refundedOn: '2026-12-02', amount: 6000, method: 'transfer', accountLast5: '12345' })).toBe('已退還 NT$ 6,000（12/2 轉帳退還至末五碼 12345）')
    expect(refundedLine({ refundedOn: '2026-11-30', amount: 1000, method: 'cash', accountLast5: '' })).toBe('已退還 NT$ 1,000（11/30 現金退還）')
  })
})
