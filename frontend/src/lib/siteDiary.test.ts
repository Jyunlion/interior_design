import { describe, expect, it } from 'vitest'
import type { SiteLog } from '../api/types.ts'
import { crewsThere, diaryText, monthsOf, nearestLog, searchLogs } from './siteDiary.ts'

function log(id: number, logDate: string, more: Partial<SiteLog> = {}): SiteLog {
  return { id, caseId: 1, logDate, summary: '配管', concealedWork: false, stopReason: '', fromIntake: false, photoIds: [], createdAt: '', ...more } as SiteLog
}

const logs = [log(3, '2026-12-05', { photoIds: [1, 2], captions: { 1: '廚房' } }), log(2, '2026-12-05', { crews: ['水電（阿明）2 人'] }), log(1, '2026-11-20', { concealedWork: true, photoIds: [3] })]

describe('site diary', () => {
  it('groups by month and counts a day with two logs once', () => {
    expect(monthsOf(logs).map(({ key, days, photos }) => [key, days, photos])).toEqual([
      ['2026-12', 1, 2],
      ['2026-11', 1, 1],
    ])
  })

  it('finds words in captions, crews and marks, and needs every word', () => {
    const ids = (words: string) => searchLogs(logs, words, []).map(({ id }) => id)
    expect(ids('廚房')).toEqual([3])
    expect(ids('配管 阿明')).toEqual([2])
    expect(ids('隱蔽工程')).toEqual([1])
    expect(ids('廚房 阿明')).toEqual([])
  })

  it('lands on the last log up to the day, or on the first one ever', () => {
    expect(nearestLog(logs, '2026-12-01')?.id).toBe(1)
    expect(nearestLog(logs, '2026-01-01')?.id).toBe(1)
    expect(nearestLog(logs, '2026-12-31')?.id).toBe(3)
  })

  it('leaves out the words the app wrote for a photo-only day', () => {
    expect(diaryText(log(4, '2026-12-06', { summary: '現場照片', photoIds: [9] }))).toBe('')
    expect(diaryText(log(4, '2026-12-06', { summary: '現場照片' }))).toBe('現場照片')
  })

  it('keeps an emptied crew list empty', () => {
    expect(crewsThere(log(5, '2026-12-06', { crews: [] }), [])).toEqual([])
  })
})
