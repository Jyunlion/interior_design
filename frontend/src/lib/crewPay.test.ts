import { describe, expect, it } from 'vitest'
import { applyLastPay, claimOverAgreed, contactLastPayLine, crewPayLine, crewPayRemaining, designerPayLine, lastPayHint } from './crewPay.ts'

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

  it('prefills last agreed pay only for the same trade', () => {
    const last = { amount: 65000, trade: '水電', caseId: 3, caseName: '王宅', startsOn: '2026-11-03' }
    expect(lastPayHint(last, ' 水電 ')).toEqual({ text: '上次 NT$ 65,000（王宅 11/3），已帶入，可以改', prefill: 65000 })
    expect(lastPayHint(last, '泥作')).toEqual({ text: '上次做水電 NT$ 65,000（王宅 11/3），工種不同沒帶入', prefill: null })
    expect(lastPayHint(null, '水電')).toBeNull()
    expect(contactLastPayLine(last)).toBe('上次議定 NT$ 65,000（王宅 11/3）')
  })

  it('replaces only empty or prefilled pay', () => {
    const hint = { text: '', prefill: 65000 }
    expect(applyLastPay({ text: '', auto: false }, hint)).toEqual({ text: '65000', auto: true })
    expect(applyLastPay({ text: '50000', auto: true }, hint)).toEqual({ text: '65000', auto: true })
    expect(applyLastPay({ text: '50000', auto: true }, null)).toEqual({ text: '', auto: false })
    expect(applyLastPay({ text: '40000', auto: false }, hint)).toEqual({ text: '40000', auto: false })
  })
})
