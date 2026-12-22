import { describe, expect, it } from 'vitest'
import { handoverMessage, handoverReminderMessage, quickAddChoices, receivedCount } from './handover.ts'

const caseData = { name: '信義區 陳宅', clientName: '王太太' }

describe('handover', () => {
  it('offers only the common items not listed yet', () => {
    expect(quickAddChoices([{ name: '大門鑰匙' }, { name: ' 保固書 ' }])).toEqual(['信箱鑰匙', '遙控器', '家電說明書', '剩餘材料'])
  })

  it('counts received items', () => {
    expect(receivedCount([{ receivedAt: '2026-12-19T02:00:00Z' }, { receivedAt: null }])).toBe(1)
  })

  it('lists each item with its quantity in the LINE text', () => {
    const message = handoverMessage(caseData, [
      { name: '大門鑰匙', quantity: 3 },
      { name: '遙控器', quantity: 2 },
    ])
    expect(message).toContain('・大門鑰匙 ×3\n・遙控器 ×2')
    expect(message).toContain('王太太')
  })

  it('reminds with what is still missing', () => {
    expect(handoverReminderMessage(caseData, 2, 'https://x/s/t')).toContain('還有 2 項等您確認收到')
    expect(handoverReminderMessage(caseData, 0, 'https://x/s/t')).toContain('只差簽名')
  })
})
