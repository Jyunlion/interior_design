import { describe, expect, it } from 'vitest'
import { finishOverdueDays, planRange, planStatus } from './plannedDates.ts'

describe('planStatus', () => {
  it('says nothing without planned dates', () => {
    expect(planStatus({ startOn: '', finishOn: '' }, '2026-12-10')).toBeNull()
  })

  it('shows both dates before work starts', () => {
    expect(planStatus({ startOn: '2026-12-15', finishOn: '2027-02-28' }, '2026-12-10')).toEqual({ text: '預計 2026/12/15 開工，2027/2/28 完工', late: false })
  })

  it('counts down to the finish date while building', () => {
    expect(planStatus({ startOn: '2026-12-01', finishOn: '2026-12-31' }, '2026-12-10')).toEqual({ text: '預計 2026/12/31 完工，剩 21 天', late: false })
    expect(planStatus({ startOn: '', finishOn: '2026-12-10' }, '2026-12-10')?.text).toBe('預計 2026/12/10 完工，就是今天')
  })

  it('warns once the finish date has passed without client acceptance', () => {
    expect(planStatus({ startOn: '', finishOn: '2026-12-01' }, '2026-12-10')).toEqual({ text: '預計 2026/12/1 完工，已超過 9 天', late: true })
    expect(finishOverdueDays({ startOn: '', finishOn: '2026-12-01', acceptedAt: '2026-12-05T02:00:00Z' }, '2026-12-10')).toBe(0)
  })

  it('switches to the actual acceptance date once the client has accepted', () => {
    expect(planStatus({ startOn: '2026-12-15', finishOn: '2027-03-15', acceptedAt: '2027-03-09T17:00:00Z' }, '2027-03-20')).toEqual({ text: '已於 2027/3/10 驗收', late: false })
    expect(planStatus({ startOn: '', finishOn: '', acceptedAt: '2027-03-09T17:00:00Z' }, '2027-03-20')).toEqual({ text: '已於 2027/3/10 驗收', late: false })
  })

  it('shows only the start date when no finish date is set', () => {
    expect(planStatus({ startOn: '2026-12-15', finishOn: '' }, '2026-12-20')).toEqual({ text: '預計 2026/12/15 開工', late: false })
  })
})

describe('planRange', () => {
  it('describes the planned period for the client', () => {
    expect(planRange('2026-12-15', '2027-02-28')).toBe('預計工期 2026/12/15～2027/2/28')
    expect(planRange('', '2027-02-28')).toBe('預計 2027/2/28 完工')
    expect(planRange('2026-12-15', '')).toBe('預計 2026/12/15 開工')
    expect(planRange()).toBe('')
  })

  it('shows the acceptance date instead of the plan once accepted', () => {
    expect(planRange('2026-12-15', '2027-03-15', '2027-03-09T17:00:00Z')).toBe('已於 2027/3/10 驗收')
  })
})
