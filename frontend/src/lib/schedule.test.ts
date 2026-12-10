import { describe, expect, it } from 'vitest'
import type { CrewAssignment } from '../api/types.ts'
import { addDays, crewMessage, formatDayRange } from './schedule.ts'

const assignment: CrewAssignment = {
  id: 1,
  caseId: 1,
  caseName: '王宅',
  caseAddress: '台北市信義區松仁路 100 號',
  trade: '水電',
  crewName: '阿明',
  crewPhone: '',
  startsOn: '2026-12-11',
  endsOn: '2026-12-13',
  note: '管線重拉',
}

describe('schedule helpers', () => {
  it('formats single days and ranges with weekdays', () => {
    expect(formatDayRange('2026-12-11', '2026-12-11')).toBe('12/11（五）')
    expect(formatDayRange('2026-12-11', '2026-12-13')).toBe('12/11（五）～12/13（日）')
  })

  it('adds days across month ends', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
  })

  it('writes a LINE message for the crew with date, address and note', () => {
    expect(crewMessage(assignment)).toBe(
      '阿明您好，「王宅」水電工程，麻煩 12/11（五）～12/13（日） 進場。\n地址：台北市信義區松仁路 100 號\n備註：管線重拉\n有問題再跟我說，謝謝！',
    )
    expect(crewMessage({ ...assignment, crewName: '', caseAddress: '', note: '' })).toBe(
      '師傅您好，「王宅」水電工程，麻煩 12/11（五）～12/13（日） 進場。\n有問題再跟我說，謝謝！',
    )
  })
})
