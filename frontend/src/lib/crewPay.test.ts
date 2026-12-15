import { describe, expect, it } from 'vitest'
import { claimOverAgreed, crewPayLine, crewPayRemaining, designerPayLine } from './crewPay.ts'

describe('crewPay', () => {
  it('shows agreed, claimed and what is left to claim', () => {
    expect(crewPayLine({ agreed: 65000, claimed: 30000 })).toBe('議定 NT$ 65,000、已請 NT$ 30,000、還可請 NT$ 35,000')
    expect(crewPayRemaining({ agreed: 65000, claimed: 70000 })).toBe(0)
  })

  it('warns only when a claim is above what is left', () => {
    const pay = { agreed: 65000, claimed: 30000 }
    expect(claimOverAgreed(pay, 35000)).toBe('')
    expect(claimOverAgreed(pay, 36000)).toContain('還可請的 NT$ 35,000 多')
    expect(claimOverAgreed(null, 999999)).toBe('')
    expect(claimOverAgreed(pay, null)).toBe('')
  })

  it('tells the designer when claims pass the agreed pay', () => {
    expect(designerPayLine(65000, 30000)).toEqual({ text: '議定工錢 NT$ 65,000・師傅已請 NT$ 30,000・還可請 NT$ 35,000', over: false })
    expect(designerPayLine(65000, 70000).over).toBe(true)
    expect(designerPayLine(65000, 70000).text).toContain('超過 NT$ 5,000')
  })
})
