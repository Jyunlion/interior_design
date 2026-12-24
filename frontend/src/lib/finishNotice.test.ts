import { describe, expect, it } from 'vitest'
import type { FinishChange } from '../api/types.ts'
import { finishDelayMessage, latestFinishChange, upcomingTrades } from './finishNotice.ts'

const caseData = { name: '林宅', clientName: '王先生', workCalendar: { offWeekdays: [0], offDates: [], workHours: '' } }
const change = (patch: Partial<FinishChange>): FinishChange => ({ id: 1, caseId: 1, fromOn: '2026-12-25', toOn: '2027-01-04', reason: '連日下雨停工', changedAt: '2026-12-19T01:00:00Z', ...patch })
const trade = (name: string, startsOn: string, endsOn: string, doneAt: string | null = null) => ({ trade: name, startsOn, endsOn, doneAt })

describe('finishDelayMessage', () => {
  it('explains a later finish date with working days, reason and next trades', () => {
    const text = finishDelayMessage(caseData, change({}), [trade('油漆', '2026-12-28', '2026-12-30'), trade('水電', '2026-12-21', '2026-12-22'), trade('泥作', '2026-12-23', '2026-12-24'), trade('木工', '2027-01-02', '2027-01-03')], '2026-12-19')
    expect(text).toBe('王先生您好，「林宅」預計完工從 2026/12/25 改到 2027/1/4（晚 8 個工作天），原因：連日下雨停工。\n接下來：12/21（一） 水電、12/23（三） 泥作、12/28（一） 油漆。\n進度隨時看：')
  })

  it('uses 提前 wording for an earlier date', () => {
    const text = finishDelayMessage(caseData, change({ fromOn: '2026-12-28', toOn: '2026-12-24' }), [], '2026-12-19')
    expect(text).toBe('王先生您好，「林宅」預計完工從 2026/12/28 提前到 2026/12/24（提早 3 個工作天），原因：連日下雨停工。\n進度隨時看：')
  })

  it('omits the day count when no working day is added', () => {
    const text = finishDelayMessage(caseData, change({ fromOn: '2026-12-26', toOn: '2026-12-27' }), [], '2026-12-19')
    expect(text).toContain('改到 2026/12/27，原因')
  })
})

describe('upcomingTrades', () => {
  it('skips done and finished schedules and caps at three', () => {
    const list = [trade('a', '2026-12-10', '2026-12-12'), trade('b', '2026-12-20', '2026-12-21', '2026-12-21T00:00:00Z'), trade('c', '2026-12-22', '2026-12-23'), trade('d', '2026-12-19', '2026-12-19'), trade('e', '2026-12-24', '2026-12-25'), trade('f', '2026-12-26', '2026-12-27')]
    expect(upcomingTrades(list, '2026-12-19').map((t) => t.trade)).toEqual(['d', 'c', 'e'])
  })
})

describe('latestFinishChange', () => {
  it('returns the last change only when it has a new date', () => {
    expect(latestFinishChange([change({ id: 1 }), change({ id: 2 })])?.id).toBe(2)
    expect(latestFinishChange([change({ toOn: '' })])).toBeUndefined()
    expect(latestFinishChange([])).toBeUndefined()
  })
})
