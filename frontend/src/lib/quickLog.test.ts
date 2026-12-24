import { describe, expect, it } from 'vitest'
import type { SiteLog } from '../api/types.ts'
import { addedToLog, logOfDay, newLog } from './quickLog.ts'

const day = '2026-12-24'
const log = (change: Partial<SiteLog> = {}): SiteLog => ({ id: 5, caseId: 7, logDate: day, summary: '木作封板', concealedWork: false, photoIds: [1], stopReason: '', createdAt: '', ...change })
const note = { summary: '', concealedWork: false, photoIds: [2] }

describe('a quick note on site', () => {
  it('finds the newest log of that day and skips what a client sent in', () => {
    expect(logOfDay([log({ id: 9, fromIntake: true }), log({ id: 6 }), log(), log({ id: 8, logDate: '2026-12-23' })], day)?.id).toBe(6)
    expect(logOfDay([], day)).toBeUndefined()
  })

  it('needs no words when there are photos', () => {
    expect(newLog(day, note)).toEqual({ logDate: day, summary: '現場照片', concealedWork: false, photoIds: [2], stopReason: '' })
  })

  it('adds words and photos to the log of today and keeps everything already there', () => {
    expect(addedToLog(log({ stopReason: 'weather' }), { summary: '水電到場\n', concealedWork: true, photoIds: [1, 2] })).toEqual({
      logDate: day,
      summary: '木作封板\n水電到場',
      concealedWork: true,
      photoIds: [1, 2],
      stopReason: 'weather',
    })
    expect(addedToLog(log(), note).summary).toBe('木作封板')
    expect(addedToLog(log({ summary: '現場照片' }), { ...note, summary: '拆除完成' }).summary).toBe('拆除完成')
  })

  it('changes nothing when the same note is sent again after a lost answer', () => {
    const input = { summary: '水電到場', concealedWork: false, photoIds: [2] }
    const once = log(addedToLog(log(), input))
    expect(addedToLog(once, input)).toEqual(addedToLog(log(), input))
  })
})
