import { describe, expect, it } from 'vitest'
import { visitDayChoices, weekdayText } from './visitDays.ts'

const labels = (today: string) => visitDayChoices(today).map(({ label, value }) => `${label} ${value}`)

describe('visitDayChoices', () => {
  it('offers this and next Saturday, never the same day twice', () => {
    expect(labels('2026-12-15')).toEqual(['今天 2026-12-15', '明天 2026-12-16', '這週六 2026-12-19', '下週六 2026-12-26'])
    expect(labels('2026-12-18')).toEqual(['今天 2026-12-18', '明天 2026-12-19', '下週六 2026-12-26'])
    expect(labels('2026-12-19')).toEqual(['今天 2026-12-19', '明天 2026-12-20', '下週六 2026-12-26'])
    expect(labels('2026-12-20')).toEqual(['今天 2026-12-20', '明天 2026-12-21', '下週六 2026-12-26'])
  })

  it('names the weekday, and nothing for a day not chosen yet', () => {
    expect(weekdayText('2026-12-19')).toBe('週六')
    expect(weekdayText('')).toBe('')
  })
})
