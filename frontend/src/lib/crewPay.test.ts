import { describe, expect, it } from 'vitest'
import { agreedPayChanged, agreedPayMessage, applyLastPay, claimOverAgreed, contactLastPayLine, crewPayLine, crewPayRemaining, designerPayLine, lastPayHint } from './crewPay.ts'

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

  it('writes a short agreed pay confirmation with the crew greeting and optional link', () => {
    const crew = { caseName: '王宅', trade: '水電 ', crewName: '阿明', startsOn: '2026-12-16', endsOn: '2026-12-18' }
    expect(agreedPayMessage(crew, 65000)).toBe('阿明師傅您好，王宅 水電 12/16–12/18 工錢講好 NT$ 65,000，有問題再跟我說')
    expect(agreedPayMessage({ ...crew, crewName: '大成工程行', endsOn: '2026-12-16' }, 8000, 'https://x.test/s/abc')).toBe(
      '大成工程行您好，王宅 水電 12/16 工錢講好 NT$ 8,000，有問題再跟我說\nhttps://x.test/s/abc',
    )
    expect(agreedPayMessage({ ...crew, crewName: '' }, 65000)).toMatch(/^師傅您好，王宅/)
  })

  it('treats only a newly set or changed agreed pay as worth confirming', () => {
    expect(agreedPayChanged(undefined, 65000)).toBe(true)
    expect(agreedPayChanged(null, 65000)).toBe(true)
    expect(agreedPayChanged(60000, 65000)).toBe(true)
    expect(agreedPayChanged(65000, 65000)).toBe(false)
    expect(agreedPayChanged(65000, null)).toBe(false)
    expect(agreedPayChanged(undefined, null)).toBe(false)
  })
})
