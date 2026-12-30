import { describe, expect, it } from 'vitest'
import { warrantyLines, warrantyStretches } from './warrantyTape.ts'

const period = { startsOn: '2026-01-01', endsOn: '2026-04-11', daysLeft: 75, status: 'active' as const }

describe('warrantyStretches', () => {
  it('draws every trade on the scale of the longest one, with today at the same place', () => {
    const longer = { ...period, endsOn: '2026-07-20', daysLeft: 175 }
    expect(warrantyStretches([period, longer])).toEqual({ today: 12.5, stretches: [{ length: 50, used: 25 }, { length: 100, used: 12.5 }] })
  })

  it('marks no today once every warranty has ended, or before it starts', () => {
    expect(warrantyStretches([{ ...period, daysLeft: -1 }])).toEqual({ today: null, stretches: [{ length: 100, used: 100 }] })
    expect(warrantyStretches([{ ...period, daysLeft: 101 }])).toEqual({ today: null, stretches: [{ length: 100, used: 0 }] })
    expect(warrantyStretches([{ ...period, daysLeft: 0 }]).today).toBe(100)
  })
})

describe('warrantyLines', () => {
  const warranty = { ...period, months: 12 }

  it('needs one line only when every trade ends together', () => {
    const paint = { ...warranty, trade: '油漆', note: '' }
    expect(warrantyLines({ ...warranty, items: [paint] })).toEqual([])
    expect(warrantyLines({ ...warranty, items: [{ ...paint, note: '燈具除外' }] })).toHaveLength(2)
    expect(warrantyLines({ ...warranty, items: [{ ...paint, endsOn: '2027-01-01' }] }).map(({ trade }) => trade)).toEqual(['油漆', '其他工程'])
  })
})
