import { describe, expect, it } from 'vitest'
import { intakeNeedsReminder, intakeReminderMessage, quoteNeedsReminder, quoteReminderMessage, remindedOnText } from './clientReminders.ts'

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

describe('remindedOnText', () => {
  it('shows the Taipei date of the last reminder', () => {
    expect(remindedOnText('2026-12-15T17:00:00Z')).toBe('上次提醒 12/16')
    expect(remindedOnText(null)).toBe('')
  })
})
