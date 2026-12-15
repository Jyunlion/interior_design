import { describe, expect, it } from 'vitest'
import {
  changeOrderNeedsReminder,
  changeOrderReminderMessage,
  intakeNeedsReminder,
  intakeReminderMessage,
  quoteNeedsReminder,
  quoteReminderMessage,
  remindedOnText,
} from './clientReminders.ts'

describe('quote reminders', () => {
  it('only reminds about sent quotes expiring within three days or already expired', () => {
    expect(quoteNeedsReminder({ validUntil: '2026-12-18', expired: false }, '2026-12-15')).toBe(true)
    expect(quoteNeedsReminder({ validUntil: '2026-12-15', expired: false }, '2026-12-15')).toBe(true)
    expect(quoteNeedsReminder({ validUntil: '2026-12-19', expired: false }, '2026-12-15')).toBe(false)
    expect(quoteNeedsReminder({ validUntil: '2026-12-10', expired: true }, '2026-12-15')).toBe(true)
    expect(quoteNeedsReminder({ validUntil: '', expired: false }, '2026-12-15')).toBe(false)
  })

  it('greets by client name unless the case name already has it', () => {
    const quote = { validUntil: '2026-12-31', expired: false }
    expect(quoteReminderMessage({ name: '信義區', clientName: '王先生' }, quote, 'https://x/s/t')).toBe(
      '王先生您好，之前傳給您的報價有效到 12/31（四），如果有任何想調整的地方歡迎跟我說，確認沒問題的話可以點連結簽名：\nhttps://x/s/t',
    )
    expect(quoteReminderMessage({ name: '王先生 信義區', clientName: '王先生' }, quote, 'https://x/s/t')).toMatch(/^您好，/)
  })

  it('asks about updating an expired quote without the signing link', () => {
    const text = quoteReminderMessage({ name: '林宅', clientName: '林太太' }, { validUntil: '2026-12-10', expired: true }, 'https://x/s/t')
    expect(text).toMatch(/^林太太您好，之前傳給您的報價有效期限到 12\/10（四），已經過期了。/)
    expect(text).toContain('延長期限')
    expect(text).not.toContain('https://x/s/t')
  })
})

describe('intake reminders', () => {
  const now = new Date('2026-12-15T02:00:00Z')

  it('reminds about unfilled links two days after they were made', () => {
    expect(intakeNeedsReminder({ status: 'waiting', createdAt: '2026-12-13T02:00:00Z' }, now)).toBe(true)
    expect(intakeNeedsReminder({ status: 'waiting', createdAt: '2026-12-13T02:00:01Z' }, now)).toBe(false)
    expect(intakeNeedsReminder({ status: 'submitted', createdAt: '2026-12-01T02:00:00Z' }, now)).toBe(false)
    expect(intakeNeedsReminder({ status: 'disabled', createdAt: '2026-12-01T02:00:00Z' }, now)).toBe(false)
  })

  it('uses the label the designer gave as greeting', () => {
    expect(intakeReminderMessage('王小姐', 'https://x/s/i')).toMatch(/^王小姐您好，之前傳給您的裝修需求調查.*\nhttps:\/\/x\/s\/i$/s)
    expect(intakeReminderMessage('', 'https://x/s/i')).toMatch(/^您好，/)
  })
})

describe('change order reminders', () => {
  it('only reminds about sent change orders past their reply-by date', () => {
    expect(changeOrderNeedsReminder({ status: 'sent', replyBy: '2026-12-14' }, '2026-12-15')).toBe(true)
    expect(changeOrderNeedsReminder({ status: 'sent', replyBy: '2026-12-15' }, '2026-12-15')).toBe(false)
    expect(changeOrderNeedsReminder({ status: 'sent', replyBy: '' }, '2026-12-15')).toBe(false)
    expect(changeOrderNeedsReminder({ status: 'approved', replyBy: '2026-12-01' }, '2026-12-15')).toBe(false)
    expect(changeOrderNeedsReminder({ replyBy: '2026-12-01' }, '2026-12-15')).toBe(true)
  })

  it('states the amount and the finish-date delay with the signing link', () => {
    const order = { label: '#3 加做書櫃', total: 12000, replyBy: '2026-12-10', extraDays: 5 }
    expect(changeOrderReminderMessage({ name: '信義區', clientName: '王先生' }, order, 'https://x/s/c')).toBe(
      '王先生您好，之前傳給您的變更單「#3 加做書櫃」回覆期限是 12/10（四），不知道您看過了嗎？這張變更單追加 NT$ 12,000，完工日會延後 5 天。有任何疑問或想調整的地方都歡迎跟我說，確認沒問題的話可以點連結簽名：\nhttps://x/s/c',
    )
    const text = changeOrderReminderMessage({ name: '王先生 信義區', clientName: '王先生' }, { ...order, total: -800, extraDays: 0 }, 'https://x/s/c')
    expect(text).toMatch(/^您好，/)
    expect(text).toContain('這張變更單減少 NT$ 800。')
    expect(text).not.toContain('完工日')
  })
})

describe('remindedOnText', () => {
  it('shows the Taipei date of the last reminder and how many times', () => {
    expect(remindedOnText('2026-12-15T17:00:00Z')).toBe('上次提醒 12/16')
    expect(remindedOnText('2026-12-15T17:00:00Z', 3)).toBe('上次提醒 12/16・共 3 次')
    expect(remindedOnText(null, 2)).toBe('')
  })
})
