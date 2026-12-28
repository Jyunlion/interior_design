import { describe, expect, it } from 'vitest'
import type { CrewAssignment, ShiftedCrewVisit } from '../api/types.ts'
import { crewDateChangeMessage, crewDateChangeText, crewDatesSeenLabel } from './crewDateChange.ts'
import { crewShiftMessage } from './shiftMessages.ts'

const before = { startsOn: '2026-12-28', endsOn: '2026-12-28' }
const after = { startsOn: '2026-12-22', endsOn: '2026-12-22' }
const assignment = { caseName: '林宅', trade: '磁磚', crewName: '阿強', ...after } as CrewAssignment

describe('crewDateChangeText', () => {
  it('names the known and the new dates', () => {
    expect(crewDateChangeText(before, after)).toBe('日期改了：原本 12/28，改成 12/22，請重新確認')
    expect(crewDateChangeText(before, { startsOn: '2026-12-22', endsOn: '2026-12-24' }, false)).toBe('日期改了：原本 12/28，改成 12/22～12/24')
  })

  it('says when the date went back to the confirmed one', () => {
    expect(crewDateChangeText(before, before)).toBe('日期改回您確認過的 12/28，請重新確認')
  })
})

describe('crewDateChangeMessage', () => {
  it('tells both dates and asks for a new confirmation', () => {
    expect(crewDateChangeMessage(assignment, before, 'L')).toMatch(/^阿強師傅您好，「林宅」.*磁磚.*進場日期改了：原本 12\/28（一），改成 12\/22（二）。\n麻煩按連結重新確認：L$/)
    expect(crewDateChangeMessage(assignment, after, 'L')).toContain('進場日期改回原本的 12/22（二）。')
  })
})

describe('crewShiftMessage', () => {
  it('names an original date only when the crew ever heard one', () => {
    const visit = { ...assignment, shareToken: 't', movedFrom: before } as ShiftedCrewVisit
    expect(crewShiftMessage([visit])).toMatch(/進場日期是 12\/22（二）。\n麻煩按連結確認：/)
    expect(crewShiftMessage([{ ...visit, dateChange: { startsOn: '2026-12-29', endsOn: '2026-12-29' } }])).toContain('原本 12/29（二），改成 12/22（二）')
    expect(crewShiftMessage([visit, visit])).not.toContain('原本')
  })
})

describe('crewDatesSeenLabel', () => {
  it('tells an unseen new date from a seen one and stays quiet otherwise', () => {
    expect(crewDatesSeenLabel({ ...after, dateChange: before, datesSeenAt: null }, true)).toBe('日期改成 12/22，師傅還沒看過新日期')
    expect(crewDatesSeenLabel({ ...after, dateChange: before, datesSeenAt: '2026-12-10T06:05:00Z' }, true)).toBe('師傅 12/10 14:05 看過新日期，還沒確認進場')
    expect(crewDatesSeenLabel({ ...after, datesSeenAt: '2026-12-10T06:05:00Z' }, true)).toBe('')
    expect(crewDatesSeenLabel({ ...after, datesSeenAt: null }, false)).toBe('')
    expect(crewDatesSeenLabel({ ...after, datesSeenAt: null }, true)).toBe('師傅還沒看過 12/22 這個日期')
  })
})
