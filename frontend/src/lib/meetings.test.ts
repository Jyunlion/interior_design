import { describe, expect, it } from 'vitest'
import { meetingMessage } from './meetings.ts'

describe('meetingMessage', () => {
  it('names the client, date and topic', () => {
    expect(meetingMessage({ name: '王宅', clientName: '王先生' }, { heldOn: '2026-12-01', title: '廚房現場討論' })).toBe(
      '王先生您好，12/1（二）「王宅」廚房現場討論的討論結果整理好了，請點連結確認內容沒問題：',
    )
  })

  it('falls back to a greeting without a client name', () => {
    expect(meetingMessage({ name: '王宅', clientName: '' }, { heldOn: '2026-12-01', title: '選色' })).toMatch(/^您好，/)
  })
})
