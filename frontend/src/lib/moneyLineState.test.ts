import { describe, expect, it } from 'vitest'
import type { ShareInstallments, ShareMoneyLine } from '../api/types.ts'
import { agreedBreakdowns, agreedShares, expectedLabel, nextToBill, roughTime, signedChangesText } from './moneyLineState.ts'

describe('agreed installment shares', () => {
  it('keeps the agreed percentages when a change order is merged into a period', () => {
    const lines = [
      { amount: 160900, changes: [52000] },
      { amount: 145200, changes: [] },
      { amount: 108900, changes: [] },
    ]
    expect(agreedShares(lines)).toEqual(['30%', '40%', '30%'])
    expect(agreedBreakdowns(lines)).toEqual(['30%：NT$ 108,900＋追加 NT$ 52,000', '40%', '30%'])
  })

  it('shows deductions and a period made only of change orders', () => {
    const lines = [
      { amount: 30000, changes: [] },
      { amount: 55000, changes: [-15000] },
      { amount: 3000, changes: [3000] },
    ]
    expect(agreedBreakdowns(lines)).toEqual(['30%', '70%：NT$ 70,000－減少 NT$ 15,000', '變更單追加 NT$ 3,000'])
  })
})

describe('installments that no longer add up to the quote', () => {
  const plan = (amounts: number[], signedChanges?: number, planned = false) =>
    ({ planned, paid: 0, thisTime: 0, after: 0, signedChanges, lines: amounts.map((amount) => ({ name: '期', amount, status: 'pending' })) }) as ShareInstallments

  it('explains the difference by the signed change orders', () => {
    expect(signedChangesText(plan([829500, 1229500, 796000], 90000), 2765000)).toBe('各期合計 NT$ 2,855,000＝這份報價 NT$ 2,765,000＋已簽的變更單 NT$ 90,000')
    expect(signedChangesText(plan([829500, 1105500, 800000], -30000), 2765000)).toBe('各期合計 NT$ 2,735,000＝這份報價 NT$ 2,765,000－已簽的變更單減少 NT$ 30,000')
  })

  it('says nothing when the sums match, before confirming, or when changes do not explain the difference', () => {
    expect(signedChangesText(plan([2765000]), 2765000)).toBe('')
    expect(signedChangesText(plan([2765000], 90000), 2765000)).toBe('')
    expect(signedChangesText(plan([2855000], 90000, true), 2765000)).toBe('')
  })
})

describe('expected billing timing', () => {
  const unbroken = (text: string) => text.replaceAll(' ', '\u00a0')

  it('tells the client the first period is billed after signing', () => {
    expect(expectedLabel({ after: 'quote_confirmed' }, '2026-12-10')).toBe('簽約後請款')
    expect(expectedLabel({ after: 'quote_confirmed', soon: true }, '2026-12-10')).toBe('近期請款')
  })

  it.each([
    ['2026-12-31', '大約 12 月下旬'],
    ['2027-01-01', '大約 1 月上旬'],
    ['2027-01-10', '大約 1 月上旬'],
    ['2027-01-11', '大約 1 月中旬'],
    ['2027-01-20', '大約 1 月中旬'],
    ['2027-01-21', '大約 1 月下旬'],
    ['2027-11-30', '大約 11 月下旬'],
    ['2027-12-01', '大約 2027 年 12 月上旬'],
    ['2028-01-05', '大約 2028 年 1 月上旬'],
  ])('names the third of the month for %s, with the year once the month is ambiguous', (on, label) => {
    expect(roughTime(on, '2026-12-23')).toBe(unbroken(label))
  })

  it('joins the condition and the rough time', () => {
    expect(expectedLabel({ after: 'trade_start', trade: '油漆', on: '2027-02-28' }, '2026-12-23')).toBe(`油漆進場後請款，${unbroken('大約 2 月下旬')}`)
    expect(expectedLabel({ on: '2027-02-28' }, '2026-12-23')).toBe(unbroken('大約 2 月下旬請款'))
  })
})

describe('next period to bill', () => {
  const line = (name: string, extra: Partial<ShareMoneyLine> = {}): ShareMoneyLine => ({ name, amount: 1000, status: 'pending', ...extra })
  const next = (construction: ShareMoneyLine[], design: ShareMoneyLine[] = []) => {
    const section = (lines: ShareMoneyLine[]) => ({ lines, total: 0, paid: 0, remaining: 0 })
    return nextToBill({ construction: section(construction), designFees: section(design) })?.name
  }

  it('keeps the order of the periods unless one is about to be billed', () => {
    expect(next([line('簽約', { status: 'paid' }), line('木作完工'), line('驗收', { expected: { on: '2027-01-05' } })])).toBe('木作完工')
    expect(next([line('木作完工'), line('驗收', { expected: { after: 'accepted', soon: true } })])).toBe('驗收')
  })

  it('leaves retention and empty periods for last and compares with the design fee', () => {
    expect(next([line('保固金', { retention: true }), line('抵完', { amount: 0 }), line('驗收')])).toBe('驗收')
    expect(next([line('保固金', { retention: true })])).toBe('保固金')
    expect(next([line('驗收', { expected: { on: '2027-01-05' } })], [line('施工圖')])).toBe('驗收')
    expect(next([line('驗收')], [line('施工圖')])).toBe('施工圖')
    expect(next([line('簽約', { status: 'requested' })])).toBeUndefined()
  })
})
