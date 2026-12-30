import { describe, expect, it } from 'vitest'
import { askedTapeFrom, tapeDays, visitLanes } from './visitTape.ts'

const visit = { id: 1, trade: '泥作', caseName: '林宅', address: 'A', startsOn: '2026-12-26', endsOn: '2026-12-29', confirmed: true }

describe('visitLanes', () => {
  it('gives each case one row, with the days nobody works left out', () => {
    const lanes = visitLanes([{ ...visit, offDays: [{ date: '2026-12-27', reason: '週日' }] }, { ...visit, id: 2, trade: '防水', startsOn: '2026-12-31', endsOn: '2026-12-31', confirmed: false }], '2026-12-25')
    expect(lanes).toHaveLength(1)
    expect(lanes[0].marks.slice(0, 8)).toEqual([null, 'sure', 'off', 'sure', 'sure', null, 'asked', null])
    expect(lanes[0].spoken).toBe('泥作 12/26（六）～12/29（二）；防水 12/31（四），還沒確認')
  })

  it('leaves out visits outside the two weeks and those called off', () => {
    expect(visitLanes([{ ...visit, startsOn: '2027-01-08', endsOn: '2027-01-09' }, { ...visit, calledOff: true }], '2026-12-25')).toEqual([])
  })
})

describe('tape days', () => {
  it('writes the month only where a new one starts', () => {
    expect(tapeDays('2026-12-30').slice(0, 4).map(({ weekday, date }) => `${weekday}${date}`)).toEqual(['三30', '四31', '五1/1', '六2'])
  })

  it('starts today when the question is about next week, and on its Monday when it is further away', () => {
    expect(askedTapeFrom('2027-01-05', '2026-12-30')).toBe('2026-12-30')
    expect(askedTapeFrom('2027-01-20', '2026-12-30')).toBe('2027-01-18')
  })
})
