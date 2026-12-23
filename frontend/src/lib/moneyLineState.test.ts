import { describe, expect, it } from 'vitest'
import type { ShareMoneyLine } from '../api/types.ts'
import { agreedBreakdowns, agreedShares, expectedLabel, nextToBill, quoteGapText, roughTime } from './moneyLineState.ts'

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

describe('quoteGapText', () => {
  const found = { version: 3, total: 2855000, text: '報價＋變更單＝合計', otherVersionText: '各期目前照第 3 版報價排' }

  it('explains the difference beside its own version, and names the version beside another one', () => {
    expect(quoteGapText(found, { version: 3, total: 2765000 })).toBe('報價＋變更單＝合計')
    expect(quoteGapText(found, { version: 4, total: 2700000 })).toBe('各期目前照第 3 版報價排')
  })

  it('says nothing when the amounts agree or nothing is planned', () => {
    expect(quoteGapText({ ...found, text: undefined }, { version: 3, total: 2855000 })).toBe('')
    expect(quoteGapText(found, { version: 4, total: 2855000 })).toBe('')
    expect(quoteGapText(undefined, { version: 3, total: 1 })).toBe('')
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
