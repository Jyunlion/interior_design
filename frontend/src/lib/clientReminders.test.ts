import { describe, expect, it } from 'vitest'
import {
  acceptanceReminderMessage,
  changeOrderNeedsReminder,
  changeOrderReminderMessage,
  daysWaitingSince,
  meetingReminderMessage,
  meetingTodoMeeting,
  meetingWaitingDays,
  intakeReminderMessage,
  expiryNeedsReminder,
  quoteReminderMessage,
  remindedOnText,
  selectionsReminderMessage,
  settlementReminderMessage,
  waitedTooLong,
} from './clientReminders.ts'

describe('quote reminders', () => {
  it('only reminds about sent quotes expiring within three days or already expired', () => {
    expect(expiryNeedsReminder({ validUntil: '2026-12-18', expired: false }, '2026-12-15')).toBe(true)
    expect(expiryNeedsReminder({ validUntil: '2026-12-15', expired: false }, '2026-12-15')).toBe(true)
    expect(expiryNeedsReminder({ validUntil: '2026-12-19', expired: false }, '2026-12-15')).toBe(false)
    expect(expiryNeedsReminder({ validUntil: '2026-12-10', expired: true }, '2026-12-15')).toBe(true)
    expect(expiryNeedsReminder({ validUntil: '', expired: false }, '2026-12-15')).toBe(false)
  })

  it('greets by client name unless the case name already has it', () => {
    const quote = { validUntil: '2026-12-31', expired: false }
    expect(quoteReminderMessage({ name: '信義區', clientName: '王先生' }, quote, 'https://x/s/t')).toBe(
      '王先生您好，之前傳給您的報價有效到 12/31（四），如果有任何想調整的地方歡迎跟我說，確認沒問題的話可以點連結簽名：\nhttps://x/s/t',
    )
    expect(quoteReminderMessage({ name: '王先生 信義區', clientName: '王先生' }, quote, 'https://x/s/t')).toMatch(/^您好，/)
  })

  it('leaves the deadline out when the quote has none', () => {
    expect(quoteReminderMessage({ name: '信義區', clientName: '王先生' }, { validUntil: '', expired: false }, 'https://x/s/t')).toMatch(/^王先生您好，之前傳給您的報價不知道您看過了嗎，/)
  })

  it('asks about updating an expired quote without the signing link', () => {
    const text = quoteReminderMessage({ name: '林宅', clientName: '林太太' }, { validUntil: '2026-12-10', expired: true }, 'https://x/s/t')
    expect(text).toMatch(/^林太太您好，之前傳給您的報價有效期限到 12\/10（四），已經過期了。/)
    expect(text).toContain('延長期限')
    expect(text).not.toContain('https://x/s/t')
  })
})

describe('intake reminders', () => {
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
    const order = { label: '#3 加做書櫃', total: 12000, extraDays: 5 }
    expect(changeOrderReminderMessage({ name: '信義區', clientName: '王先生' }, order, 'https://x/s/c')).toBe(
      '王先生您好，之前傳給您的變更單「#3 加做書櫃」，不知道您看過了嗎？這張變更單追加 NT$ 12,000，完工日會延後 5 天，麻煩您儘快回覆，工地才能接著做。有任何疑問或想調整的地方都歡迎跟我說，確認沒問題的話可以點連結簽名：\nhttps://x/s/c',
    )
    const text = changeOrderReminderMessage({ name: '王先生 信義區', clientName: '王先生' }, { ...order, total: -800, extraDays: 0 }, 'https://x/s/c')
    expect(text).toMatch(/^您好，/)
    expect(text).toContain('這張變更單減少 NT$ 800，麻煩您儘快回覆')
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

describe('meeting and selections reminders', () => {
  it('counts waiting days by Taipei calendar date and reminds from 3 days', () => {
    expect(daysWaitingSince('2026-12-11T17:00:00Z', '2026-12-15')).toBe(3)
    expect(daysWaitingSince('2026-12-15T01:00:00Z', '2026-12-15')).toBe(0)
    expect(waitedTooLong(2)).toBe(false)
    expect(waitedTooLong(3)).toBe(true)
  })

  it('only counts a sent meeting note that has a link', () => {
    const note = { status: 'sent' as const, sentAt: '2026-12-10T02:00:00Z', shareToken: 't' }
    expect(meetingWaitingDays(note, '2026-12-15')).toBe(5)
    expect(meetingWaitingDays({ ...note, status: 'draft' }, '2026-12-15')).toBeNull()
    expect(meetingWaitingDays({ ...note, shareToken: '' }, '2026-12-15')).toBeNull()
  })

  it('writes polite messages with the link', () => {
    const caseData = { name: '王宅', clientName: '王先生' }
    expect(meetingReminderMessage(caseData, meetingTodoMeeting('2026-12-10 廚房 討論'), 'https://x/s/m')).toBe(
      '王先生您好，之前傳給您 12/10（四）「廚房 討論」的會議紀錄，不知道您看過了嗎？內容如果跟您記得的有出入或想補充，都歡迎跟我說；確認沒問題的話麻煩點連結按確認，之後施工就照這份進行，謝謝！\nhttps://x/s/m',
    )
    expect(selectionsReminderMessage({ name: '陳宅', clientName: '' }, 3, 'https://x/s/s')).toMatch(/^您好，之前傳給您的選材還有 3 項等您確認.*\nhttps:\/\/x\/s\/s$/s)
  })

  it('names each selection and the day to decide it, by date', () => {
    const decisions = [
      { location: '客浴', item: '地磚', by: '2027-01-08' },
      { location: '', item: '木地板', by: '2027-01-15' },
      { location: '主臥', item: '窗簾', by: '', changedFrom: '2027-01-20' },
    ]
    const message = selectionsReminderMessage({ name: '陳宅', clientName: '' }, 3, 'https://x/s/s', decisions, '2027-01-09')
    expect(message).toBe(
      [
        '您好，之前傳給您的選材還有 3 項等您確認，不知道您看過了嗎？其中這幾項要先訂貨，麻煩您先選：',
        '1. 客浴 地磚：請先選這項',
        '2. 木地板：1/15（五）前',
        '還有：主臥 窗簾',
        '想看實品或調整都歡迎跟我說，沒問題的話可以點連結選好確認，謝謝！',
        'https://x/s/s',
      ].join('\n'),
    )
    expect(message).not.toMatch(/逾期|遲|影響|1\/8/)
    expect(selectionsReminderMessage({ name: '陳宅', clientName: '' }, 1, 'l', decisions.slice(0, 1), '2027-01-09')).toContain('看過了嗎？要先訂貨，麻煩您先選：\n1. 客浴 地磚\n')
    expect(selectionsReminderMessage({ name: '陳宅', clientName: '' }, 1, 'l', decisions.slice(0, 1), '2027-01-01')).toContain('看過了嗎？要先訂貨，麻煩')
    expect(selectionsReminderMessage({ name: '陳宅', clientName: '' }, 1, 'l', decisions.slice(2), '2027-01-01')).toContain('材料要提早訂貨，麻煩您有空時先選')
  })

  it('says how many selections without a day are waiting too, so the count adds up', () => {
    const dated = { location: '客浴', item: '壁磚 1', by: '2027-01-08' }
    const unnamed = selectionsReminderMessage({ name: '陳宅', clientName: '' }, 3, 'l', [dated], '2027-01-01')
    expect(unnamed).toContain('還有 3 項等您確認')
    expect(unnamed).toContain('\n1. 客浴 壁磚 1：1/8（五）\n還有：另外 2 項也請一起看，連結裡都有\n')
    const both = selectionsReminderMessage({ name: '陳宅', clientName: '' }, 3, 'l', [dated, { location: '主臥', item: '地板', by: '' }], '2027-01-01')
    expect(both).toContain('\n還有：主臥 地板，另外 1 項也請一起看，連結裡都有\n')
  })

  it('writes acceptance and settlement reminders', () => {
    expect(acceptanceReminderMessage({ name: '林宅', clientName: '林先生' }, 3, 'https://x/s/a')).toMatch(/^林先生您好，「林宅」驗收時提到的 3 項缺失都已經改善完成，.*簽認驗收.*\nhttps:\/\/x\/s\/a$/s)
    expect(acceptanceReminderMessage({ name: '林宅', clientName: '' }, 0, 'l')).toContain('您好，「林宅」已經完工，驗收連結之前傳給您了')
    expect(settlementReminderMessage({ name: '林宅', clientName: '' }, 45000, 'l')).toContain('您好，之前傳給您「林宅」的完工結算單（本次尾款 NT$ 45,000），')
    expect(settlementReminderMessage({ name: '林宅', clientName: '' }, 0, 'l')).toContain('的完工結算單，不知道您看過了嗎？')
  })
})
