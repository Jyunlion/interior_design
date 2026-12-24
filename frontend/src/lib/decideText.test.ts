import { describe, expect, it } from 'vitest'
import { decideText } from './decideText.ts'
import { withoutPassedDays } from './passedDays.ts'

describe('decideText', () => {
  it('names the day until it has passed', () => {
    expect(decideText('2026-12-24', '2026-12-24')).toBe('最好在 12/24（四）前決定')
    expect(decideText('2026-12-13', '2026-12-24')).toBe('要先訂貨，麻煩您先選這項')
  })
})

describe('withoutPassedDays', () => {
  it('replaces only the days that passed in a report written earlier, across the new year', () => {
    const asks = '確認選材：2 項待選，最好在 12/30（三）前決定\n確認選材：1 項待選，最好在 1/8（五）前決定'
    expect(withoutPassedDays(asks, '2026-12-24')).toBe(asks)
    expect(withoutPassedDays(asks, '2027-01-05')).toBe('確認選材：2 項待選，要先訂貨，麻煩您先選這項\n確認選材：1 項待選，最好在 1/8（五）前決定')
  })
})
