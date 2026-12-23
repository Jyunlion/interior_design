import { describe, expect, it } from 'vitest'
import { agreedPayMessage, applyLastPay, claimOverAgreed, contactLastPayLine, crewPayLine, crewPayRemaining, designerPayAckLine, designerPayLine, lastPayHint, lastPayPerDay, payAckState, payTermsChanged, payTermsOf } from './crewPay.ts'

const lump = (amount: number) => ({ amount, perDay: false })
const perDay = (amount: number) => ({ amount, perDay: true })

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
    expect(lastPayHint(last, '水電工程')?.prefill).toBe(65000)
    expect(contactLastPayLine(last)).toBe('上次議定 NT$ 65,000（王宅 11/3）')
    expect(lastPayHint(last, '水電', true)).toEqual({ text: '上次包工 NT$ 65,000（王宅 11/3），算法不同沒帶入', prefill: null })
  })

  it('says when the amount is the crew price used in this case', () => {
    const used = { amount: 75060, trade: '水電', caseId: 3, caseName: '王宅', startsOn: '2026-12-20', fromPriceQuote: true }
    expect(lastPayHint(used, '水電工程')).toEqual({ text: '這案採用的師傅報價 NT$ 75,060（12/20 報），已帶入，可以改', prefill: 75060 })
    expect(lastPayHint(used, '水電', true)?.prefill).toBeNull()
  })

  it('labels a last day rate and prefills it only in day-rate mode', () => {
    const last = { amount: 2500, trade: '泥作', caseId: 3, caseName: '王宅', startsOn: '2026-11-03', perDay: true }
    expect(lastPayHint(last, '泥作', true)).toEqual({ text: '上次 點工每工 NT$ 2,500（王宅 11/3），已帶入，可以改', prefill: 2500 })
    expect(lastPayHint(last, '泥作')).toEqual({ text: '上次點工每工 NT$ 2,500（王宅 11/3），算法不同沒帶入', prefill: null })
    expect(lastPayPerDay(last, ' 泥作 ')).toBe(true)
    expect(lastPayPerDay(last, '土水')).toBe(true)
    expect(lastPayPerDay(last, '水電')).toBe(false)
    expect(lastPayPerDay({ ...last, perDay: false }, '泥作')).toBe(false)
    expect(lastPayPerDay(null, '泥作')).toBe(false)
    expect(lastPayHint(last, '水電', true)).toEqual({ text: '上次做泥作 點工每工 NT$ 2,500（王宅 11/3），工種不同沒帶入', prefill: null })
    expect(contactLastPayLine(last)).toBe('上次點工每工 NT$ 2,500（王宅 11/3）')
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
    expect(agreedPayMessage(crew, lump(65000))).toBe('阿明師傅您好，王宅 水電 12/16–12/18 工錢講好 NT$ 65,000，有問題再跟我說')
    expect(agreedPayMessage({ ...crew, crewName: '大成工程行', endsOn: '2026-12-16' }, lump(8000), 'https://x.test/s/abc')).toBe(
      '大成工程行您好，王宅 水電 12/16 工錢講好 NT$ 8,000，有問題再跟我說\nhttps://x.test/s/abc',
    )
    expect(agreedPayMessage({ ...crew, crewName: '' }, lump(65000))).toMatch(/^師傅您好，王宅/)
    expect(agreedPayMessage(crew, perDay(2500))).toBe('阿明師傅您好，王宅 水電 12/16–12/18 工錢講好 點工每工 NT$ 2,500，有問題再跟我說')
  })

  it('reads pay terms with the day rate first', () => {
    expect(payTermsOf({ agreedPay: 65000, dayRate: null })).toEqual(lump(65000))
    expect(payTermsOf({ agreedPay: null, dayRate: 2500 })).toEqual(perDay(2500))
    expect(payTermsOf({ agreedPay: null })).toBeNull()
  })

  it('treats only newly set or changed pay terms as worth confirming', () => {
    expect(payTermsChanged(null, lump(65000))).toBe(true)
    expect(payTermsChanged(lump(60000), lump(65000))).toBe(true)
    expect(payTermsChanged(lump(65000), lump(65000))).toBe(false)
    expect(payTermsChanged(lump(65000), null)).toBe(false)
    expect(payTermsChanged(null, null)).toBe(false)
    expect(payTermsChanged(lump(2500), perDay(2500))).toBe(true)
    expect(payTermsChanged(perDay(2500), perDay(2800))).toBe(true)
  })

  it('compares the acknowledgment with both the amount and the pay type', () => {
    const ack = { at: '2026-12-15T02:00:00Z', by: '阿土', amount: 2500, perDay: true }
    expect(payAckState(perDay(2500), ack).kind).toBe('agreed')
    expect(payAckState(lump(2500), ack).kind).toBe('changed')
    expect(payAckState(lump(65000), { ...ack, amount: 65000, perDay: undefined }).kind).toBe('agreed')
    expect(designerPayAckLine(perDay(2800), ack)).toEqual({ text: '工錢改過，師傅 12/15 同意的是 點工每工 NT$ 2,500，待再確認', agreed: false })
    expect(designerPayAckLine(perDay(2500), null)).toBeNull()
  })
})
