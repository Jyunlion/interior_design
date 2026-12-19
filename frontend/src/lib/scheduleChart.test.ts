import { describe, expect, it } from 'vitest'
import { scheduleBeyondFinish, scheduleChart } from './scheduleChart.ts'

describe('scheduleChart', () => {
  it('places each trade on its own row across the whole schedule', () => {
    const chart = scheduleChart(
      [
        { trade: '水電', startsOn: '2026-12-01', endsOn: '2026-12-02' },
        { trade: '拆除', startsOn: '2026-11-30', endsOn: '2026-11-30' },
        { trade: '水電', startsOn: '2026-12-08', endsOn: '2026-12-09' },
      ],
      '2026-12-04',
    )
    expect(chart?.from).toBe('2026-11-30')
    expect(chart?.to).toBe('2026-12-09')
    expect(chart?.rows.map((row) => row.trade)).toEqual(['拆除', '水電'])
    expect(chart?.rows[1].bars).toEqual([
      { left: 10, width: 20, label: '12/1（二）～12/2（三）' },
      { left: 80, width: 20, label: '12/8（二）～12/9（三）' },
    ])
    expect(chart?.today).toBe(45)
  })

  it('hides today outside the schedule and skips empty input', () => {
    expect(scheduleChart([{ trade: '油漆', startsOn: '2026-12-01', endsOn: '2026-12-01' }], '2027-01-01')?.today).toBeNull()
    expect(scheduleChart([], '2026-12-01')).toBeNull()
  })
})

describe('scheduleBeyondFinish', () => {
  const items = [
    { trade: '水電', startsOn: '2027-02-01', endsOn: '2027-02-20' },
    { trade: '油漆', startsOn: '2027-03-01', endsOn: '2027-03-10' },
  ]

  it('returns the latest upcoming end date after the finish date', () => {
    expect(scheduleBeyondFinish(items, '2027-02-26', '2027-02-10')).toBe('2027-03-10')
  })

  it('returns empty when consistent, past or without a finish date', () => {
    expect(scheduleBeyondFinish(items, '2027-03-10', '2027-02-10')).toBe('')
    expect(scheduleBeyondFinish(items, '2027-02-26', '2027-03-11')).toBe('')
    expect(scheduleBeyondFinish(items, undefined, '2027-02-10')).toBe('')
  })
})
