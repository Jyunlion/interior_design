import { describe, expect, it } from 'vitest'
import type { Crew, CrewAssignmentInput } from '../api/types.ts'
import { crewAutofill, crewOptions, findCrew, knownTrades } from './crews.ts'

const crews: Crew[] = [
  { name: '阿明', trade: '水電', phone: '0912-345-678', lastSeen: '2026-12-11' },
  { name: '陳師傅', trade: '泥作', phone: '', lastSeen: '2026-12-01' },
  { name: '阿明', trade: '冷氣', phone: '0912-000-111', lastSeen: '2026-10-01' },
]

const blank: CrewAssignmentInput = { trade: '', crewName: '', crewPhone: '', startsOn: '2026-12-20', endsOn: '', note: '' }

describe('crews', () => {
  it('prefers the crew of the typed trade', () => {
    expect(findCrew(crews, ' 阿明 ', '冷氣')?.phone).toBe('0912-000-111')
    expect(findCrew(crews, '阿明', '')?.trade).toBe('水電')
    expect(findCrew(crews, '小王', '')).toBeUndefined()
    expect(findCrew(crews, '', '')).toBeUndefined()
  })

  it('fills only empty trade and phone', () => {
    expect(crewAutofill(crews, blank, '阿明')).toEqual({ crewName: '阿明', trade: '水電', crewPhone: '0912-345-678' })
    expect(crewAutofill(crews, { ...blank, trade: '冷氣', crewPhone: '02-1234' }, '阿明')).toEqual({ crewName: '阿明' })
    expect(crewAutofill(crews, blank, '陳師傅')).toEqual({ crewName: '陳師傅', trade: '泥作' })
    expect(crewAutofill(crews, blank, '阿')).toEqual({ crewName: '阿' })
  })

  it('lists crews of the typed trade first', () => {
    expect(crewOptions(crews, '泥作').map((crew) => crew.name)).toEqual(['陳師傅', '阿明', '阿明'])
    expect(knownTrades(crews)).toEqual(['水電', '泥作', '冷氣'])
  })
})
