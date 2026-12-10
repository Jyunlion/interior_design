import { describe, expect, it } from 'vitest'
import { warrantyVisitMessage } from './warranty.ts'

const warranty = { startsOn: '2025-12-20', endsOn: '2026-12-20', daysLeft: 10, status: 'expiring' as const }

describe('warrantyVisitMessage', () => {
  it('greets the client and names the end date', () => {
    expect(warrantyVisitMessage({ name: '王宅', clientName: '王先生' }, warranty)).toBe(
      '王先生您好，「王宅」的保固將在 2026/12/20 到期。想跟您約個時間回訪，看看有沒有需要保固維修的地方，請回覆您方便的日期與時段，謝謝！',
    )
  })

  it('falls back to a plain greeting without a client name', () => {
    expect(warrantyVisitMessage({ name: '王宅', clientName: '' }, warranty)).toMatch(/^您好，「王宅」/)
  })
})
