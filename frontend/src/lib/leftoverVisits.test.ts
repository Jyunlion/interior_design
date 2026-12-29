import { describe, expect, it } from 'vitest'
import type { LeftoverVisit } from '../api/types.ts'
import { calledOffStatus } from './leftoverVisits.ts'

const visit = { startsOn: '2027-01-02', endsOn: '2027-01-06', told: { startsOn: '2027-01-02', endsOn: '2027-01-06' }, toldOffAt: null, seenOffAt: null } as LeftoverVisit

describe('a visit that was called off', () => {
  it('says one thing: whether the crew knows it need not come', () => {
    expect(calledOffStatus(visit)).toBe('他還以為要來，還沒告訴他取消')
    expect(calledOffStatus({ ...visit, told: { startsOn: '2027-01-04', endsOn: '2027-01-04' } })).toBe('他還以為 1/4 要來，還沒告訴他取消')
    expect(calledOffStatus({ ...visit, told: null })).toBe('沒跟他說過日期，不用通知')
    expect(calledOffStatus({ ...visit, toldOffAt: '2026-12-29T04:00:00Z' })).toBe('✓ 12/29 12:00 已傳')
  })
})
