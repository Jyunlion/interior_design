import { describe, expect, it } from 'vitest'
import type { CrewClaimPay } from '../api/types.ts'
import { claimOver, claimStanding, dayRateText } from './claimPay.ts'
import { designerLaborLine } from './crewLabor.ts'
import { designerPayLine } from './crewPay.ts'

const pay = (parts: Partial<CrewClaimPay>): CrewClaimPay => ({ agreed: 158000, dayRate: null, workerDays: 0, charged: 0, recorded: 0, paid: 0, elsewhere: 0, ...parts })

describe('a claim against the agreed pay', () => {
  it('gives the same excess as the schedule', () => {
    const claim = { amount: 60000, pay: pay({ charged: 160000, recorded: 90000, paid: 90000 }) }
    expect(claimStanding(claim)).toEqual({ waiting: 10000, left: 58000, over: 2000 })
    expect(designerPayLine(158000, 160000).text).toContain('超過 NT$ 2,000')
    expect(claimStanding(claim, 58000)?.over).toBe(0)
  })

  it('counts day-rate visits by the reported work', () => {
    const days = [{ workOn: '2026-12-01', workers: 2, note: '' }]
    const claim = { amount: 9000, pay: pay({ agreed: 6000, dayRate: 3000, workerDays: 2, charged: 9000 }) }
    expect(claimOver(claim)).toBe(3000)
    expect(designerLaborLine(3000, days, 9000).text).toContain('超過 NT$ 3,000')
    expect(dayRateText(claim.pay)).toBe('點工 2 工 × NT$ 3,000')
  })

  it('has nothing to compare without an agreement', () => {
    expect(claimStanding({ amount: 9000, pay: pay({ agreed: null, charged: 9000 }) })).toBeNull()
    expect(claimOver({ amount: 9000 })).toBe(0)
  })
})
