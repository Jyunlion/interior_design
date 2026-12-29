import { describe, expect, it } from 'vitest'
import type { SiteLog } from '../api/types.ts'
import { logOfDay } from './quickLog.ts'

const day = '2026-12-24'
const log = (change: Partial<SiteLog> = {}): SiteLog => ({ id: 5, caseId: 7, logDate: day, summary: '木作封板', concealedWork: false, photoIds: [1], stopReason: '', createdAt: '', ...change })

describe('a quick note on site', () => {
  it('finds the newest log of that day and skips what a client sent in', () => {
    expect(logOfDay([log({ id: 6 }), log({ id: 9, onlyMe: true })], day)?.id).toBe(6)
    expect(logOfDay([log({ id: 6 }), log({ id: 9, onlyMe: true })], day, true)?.id).toBe(9)
    expect(logOfDay([log({ id: 9, fromIntake: true }), log({ id: 6 }), log(), log({ id: 8, logDate: '2026-12-23' })], day)?.id).toBe(6)
    expect(logOfDay([], day)).toBeUndefined()
  })
})
