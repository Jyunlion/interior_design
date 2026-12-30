import { describe, expect, it } from 'vitest'
import type { CrewExtraAsk, CrewIssue } from '../api/types.ts'
import { extraAskText, extraLines, extraPending, extrasToSave, extrasUndecided, payWithExtras } from './crewExtras.ts'

const pending: CrewExtraAsk = { issueId: 4, description: '排水管爛掉，追加 6000', amount: 6000, state: 'pending', included: false }
const approved: CrewExtraAsk = { ...pending, issueId: 5, state: 'approved' }
const plain = (text: string) => text.replace(/\s/g, ' ')
import { payOfferText } from './crewIssuePay.ts'

describe('師傅追加的錢', () => {
  it.each([
    [{}, true],
    [{ status: 'handled' }, true],
    [{ asksExtra: false }, false],
    [{ extraDeclined: true }, false],
    [{ changeOrderId: 3 }, false],
    [{ status: 'withdrawn' }, false],
    [{ status: 'dismissed' }, false],
  ] as [Partial<CrewIssue>, boolean][])('%o 還要不要決定：%s', (change, expected) => {
    expect(extraPending({ asksExtra: true, changeOrderId: null, status: 'open', ...change })).toBe(expected)
  })

  it('說得出金額就寫金額', () => {
    const issue = { crewName: '阿明', reporter: '', changeOrderId: null, status: 'open' } as const
    expect(plain(extraAskText({ ...issue, extraTotal: 6000 }))).toBe('阿明要加 NT$ 6,000')
    expect(extraAskText(issue)).toBe('阿明要加錢')
  })

  it('沒選含不含就還不能存', () => {
    expect(extrasUndecided([pending], {})).toBe(true)
    expect(extrasUndecided([pending], { 4: false })).toBe(false)
    expect(extrasUndecided([{ ...pending, included: true }], {})).toBe(false)
  })

  it('業主同意過又還沒含的才加上去，而且只加一次', () => {
    const choices = { 4: false, 5: false }
    expect(payWithExtras(65000, [pending, approved], choices)).toBe(71000)
    expect(extrasToSave([pending, approved], choices)).toEqual([{ issueId: 4, included: false }, { issueId: 5, included: true }])
    expect(payWithExtras(71000, [approved], { 5: true })).toBe(71000)
  })

  it('工錢旁邊寫明含不含', () => {
    const lines = (asks: CrewExtraAsk[], agreedPay: number | null = 65000) => extraLines({ agreedPay, extraAsks: asks }).map(({ text }) => plain(text))
    expect(lines([pending, approved, { ...pending, included: true }])).toEqual(['還沒含追加 NT$ 6,000', '還沒含業主同意的追加 NT$ 6,000', '已含追加 NT$ 6,000'])
    expect(lines([{ ...pending, amount: 0 }])).toEqual(['還沒含追加的錢'])
    expect(lines([pending], null)).toEqual([])
  })

  it('改工錢時先說原本含不含', () => {
    expect(plain(payOfferText({ agreedPay: 71000, added: 2000, included: 6000 }))).toBe('原本 NT$ 71,000 已含這筆追加 NT$ 6,000，照變更單的成本再加 NT$ 2,000')
    expect(plain(payOfferText({ agreedPay: 71000, added: -6000, included: 6000 }))).toBe('原本 NT$ 71,000 含這筆追加 NT$ 6,000，業主沒同意，減 NT$ 6,000')
  })
})
