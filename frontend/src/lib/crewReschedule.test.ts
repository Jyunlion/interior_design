import { describe, expect, it } from 'vitest'
import type { CrewNeighbor } from '../api/types.ts'
import { applyReasonChip, initialRescheduleStart, isUnchanged, latestReschedule, missingReason, newOverlaps, nextWorkable, nobodyWorks, overlapWarning, pickedReason, proposedEnd, workableDates } from './crewReschedule.ts'

function neighbor(trade: string, startsOn: string, endsOn: string, status: CrewNeighbor['status'] = 'pending'): CrewNeighbor {
  return { trade, startsOn, endsOn, status, previous: false }
}

const crew = {
  startsOn: '2026-12-14',
  endsOn: '2026-12-18',
  neighbors: [neighbor('水電', '2026-12-10', '2026-12-13', 'done'), neighbor('木作', '2026-12-21', '2026-12-28'), neighbor('冷氣', '2026-12-15', '2026-12-16')],
}

describe('crew reschedule', () => {
  it('starts from the current start date, or today once it has passed', () => {
    expect(initialRescheduleStart(crew, '2026-12-11')).toBe('2026-12-14')
    expect(initialRescheduleStart(crew, '2026-12-15')).toBe('2026-12-15')
  })

  it('takes dates up to a year from today, or from the last day when the visit is later', () => {
    expect(latestReschedule(crew, '2026-12-11')).toBe('2027-12-18')
    expect(latestReschedule(crew, '2027-02-01')).toBe('2028-02-01')
  })

  it('keeps the original duration when no end date is given', () => {
    expect(proposedEnd(crew, '2026-12-17', '')).toBe('2026-12-21')
    expect(proposedEnd(crew, '2026-12-17', '2026-12-19')).toBe('2026-12-19')
    expect(isUnchanged(crew, '2026-12-14', '')).toBe(true)
    expect(isUnchanged(crew, '2026-12-14', '2026-12-16')).toBe(false)
  })

  it('keeps the same number of working days when the case has a calendar', () => {
    const withCalendar = { ...crew, workCalendar: { offWeekdays: [0], offDates: [{ date: '2026-12-25', reason: '行憲紀念日' }] } }
    expect(proposedEnd(withCalendar, '2026-12-21', '')).toBe('2026-12-26')
    expect(proposedEnd(withCalendar, '2026-12-24', '')).toBe('2026-12-30')
  })

  describe('on days nobody can work', () => {
    const workCalendar = { offWeekdays: [0], offDates: [{ date: '2026-12-25', reason: '行憲紀念日' }] }
    const onSite = { ...crew, workCalendar }

    it('offers the next day the crew can work', () => {
      expect(nextWorkable(onSite, '2026-12-20', '進場')).toEqual({ text: '12/20（日）不能施工，最近可以進場的是 12/21（一）。', day: '2026-12-21' })
      expect(nextWorkable(onSite, '2026-12-25', '施工')).toEqual({ text: '12/25（五）行憲紀念日不能施工，最近可以施工的是 12/26（六）。', day: '2026-12-26' })
      expect(nextWorkable({ ...onSite, sundayWork: true }, '2026-12-20', '進場')).toBeNull()
      expect(nextWorkable(onSite, '2026-12-21', '進場')).toBeNull()
      expect(nextWorkable(onSite, '', '進場')).toBeNull()
    })

    it('counts the kept working days from the day the crew really enters', () => {
      expect(proposedEnd(onSite, '2026-12-20', '')).toBe('2026-12-26')
      expect(proposedEnd({ ...onSite, sundayWork: true }, '2026-12-20', '')).toBe('2026-12-24')
      expect(initialRescheduleStart(onSite, '2026-12-20')).toBe('2026-12-21')
      expect(isUnchanged({ ...onSite, startsOn: '2026-12-21', endsOn: '2026-12-24' }, '2026-12-20', '2026-12-24')).toBe(true)
    })

    it('refuses dates without a working day and finds the next ones for the same work', () => {
      expect(nobodyWorks(onSite, '2026-12-20', '2026-12-20')).toBe(true)
      expect(nobodyWorks(onSite, '2026-12-20', '2026-12-21')).toBe(false)
      expect(workableDates({ ...onSite, startsOn: '2026-12-14', endsOn: '2026-12-15' }, { startsOn: '2026-12-20', endsOn: '2026-12-20' })).toEqual({ startsOn: '2026-12-21', endsOn: '2026-12-22' })
      expect(workableDates(onSite, { startsOn: '2026-12-20', endsOn: '2026-12-21' })).toBeNull()
    })

    it('ignores an overlap on a day one of the two is off', () => {
      const sunday = { ...neighbor('油漆', '2026-12-20', '2026-12-20'), sundayWork: true }
      expect(newOverlaps({ ...onSite, neighbors: [sunday] }, '2026-12-19', '2026-12-22')).toEqual([])
      expect(newOverlaps({ ...onSite, sundayWork: true, neighbors: [sunday] }, '2026-12-19', '2026-12-22')).toEqual([sunday])
    })
  })

  it('warns only about trades the new dates would newly overlap', () => {
    expect(overlapWarning(crew, '2026-12-17', '')).toBe('改到 12/17～12/21 會和木作（12/21 進場）重疊，設計師會再跟你確認')
    expect(newOverlaps(crew, '2026-12-15', '')).toEqual([])
    expect(newOverlaps(crew, '2026-12-09', '2026-12-12')).toEqual([])
    expect(overlapWarning(crew, '', '')).toBe('')
  })

  it('lists every newly overlapped trade in date order', () => {
    const later = { ...crew, startsOn: '2026-12-01', endsOn: '2026-12-02' }
    expect(overlapWarning(later, '2026-12-16', '2026-12-22')).toBe('改到 12/16～12/22 會和冷氣（12/15 進場）、木作（12/21 進場）重疊，設計師會再跟你確認')
  })

  it('fills the reason from a chip and keeps what was typed after it', () => {
    expect(applyReasonChip('', '天候（下雨）')).toBe('天候（下雨）')
    expect(applyReasonChip('天候（下雨）', '材料未到')).toBe('材料未到')
    expect(applyReasonChip('身體不適：週一再去', '材料未到')).toBe('材料未到：週一再去')
    expect(applyReasonChip('週三才能過去', '前一個工地延誤')).toBe('前一個工地延誤：週三才能過去')
    expect(applyReasonChip('', '其他')).toBe('其他：')
    expect(pickedReason('材料未到：週一再去')).toBe('材料未到')
    expect(pickedReason('自己寫的')).toBe('')
  })

  it('requires a real reason', () => {
    expect(missingReason('  ')).toBe(true)
    expect(missingReason('其他：')).toBe(true)
    expect(missingReason('其他：鄰居抗議')).toBe(false)
    expect(missingReason('材料未到')).toBe(false)
  })
})
