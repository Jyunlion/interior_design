import { describe, expect, it } from 'vitest'
import { lineOf, statementOf } from '../test/vendorCheck.ts'
import { checkMath, groupLines, maybeRecorded, maybeSameLine, sameVendor, statementMonth, toPay, toSave, usualTrade, vendorQuestion, wholeGroupMatching, withTicks } from './vendorCheck.ts'

const tiles = lineOf(1, 12000, { ticked: true })
const wall = lineOf(2, 28600, { ticked: true, item: '壁磚', spentOn: '2026-12-05', site: '信義區住宅', caseName: '王先生 信義區住宅', vendorAmount: 30100 })
const paid = lineOf(3, 2400, { ticked: true, item: '門檻石', paidOn: '2026-12-10' })
const left = lineOf(4, 900)

describe('checking a vendor statement', () => {
  it('counts only ticked unpaid lines at our own amount and explains the rest', () => {
    const math = checkMath(statementOf({ lines: [tiles, wall, paid, left], asks: [{ what: '運費', amount: 700, on: '' }], total: 45300 }))
    expect(math).toMatchObject({ sum: 40600, gap: 4700, unexplained: 100, matches: false })
    expect(math.differences.map(({ by }) => by)).toEqual([1500, 2400, 700])
  })

  it('matches only when something is ticked and the totals are equal', () => {
    expect(checkMath(statementOf({ lines: [tiles], total: 12000 })).matches).toBe(true)
    expect(checkMath(statementOf({ lines: [left], total: 0 })).matches).toBe(false)
    expect(checkMath(statementOf({ lines: [tiles], total: null }))).toMatchObject({ gap: null, matches: false })
  })

  it('asks the vendor politely with the site instead of the client name', () => {
    const twice = lineOf(5, 1000, { ticked: true, item: '填縫劑', vendorAmount: 2000 })
    const text = vendorQuestion(statementOf({ lines: [tiles, wall, paid, twice], asks: [{ what: '運費', amount: 700, on: '2026-12-05' }], total: 46200 }))
    expect(text).toBe(
      [
        '大同磁磚您好，12 月的帳單我對過了，帳單合計 NT$ 46,200，我這邊對到 NT$ 41,600，差 NT$ 4,600，想請您幫忙看一下：',
        '1. 12/5 信義區住宅「壁磚」：帳單 NT$ 30,100，我這邊是 NT$ 28,600',
        '2. 12/3 林宅「門檻石」：12/10 已經付過，帳單又列了 NT$ 2,400',
        '3. 12/3 林宅「填縫劑」：帳單 NT$ 2,000，我這邊是 NT$ 1,000，是不是列了兩次？',
        '4. 12/5 「運費」 NT$ 700：我這邊找不到，請問是送到哪個工地？',
        '另外還差 NT$ 1,000 找不到是哪一筆，方便的話請傳明細給我。',
        '確認後我就安排付款，謝謝！',
      ].join('\n'),
    )
    expect(text).not.toContain('王先生')
  })

  it('keeps ticks and noted amounts, and pays only what is ticked and unpaid', () => {
    const statement = statementOf({ lines: [tiles, wall, paid, left], total: 40600 })
    expect(toSave(statement).lines.map(({ expenseId }) => expenseId)).toEqual([1, 2, 3])
    expect(toPay(statement, 'cheque', '2026-12-26')).toEqual({ vendor: '大同磁磚', month: '2026-12', total: 40600, paidOn: '2026-12-26', method: 'cheque', expenses: [{ id: 1, amount: 12000 }, { id: 2, amount: 28600 }] })
  })

  it('offers to tick everything when the whole month adds up', () => {
    const old = lineOf(6, 100, { spentOn: '2026-11-20' })
    const statement = statementOf({ lines: [old, lineOf(1, 12000), left, { ...paid, ticked: false }], total: 13000 })
    expect(groupLines(statement).earlier).toEqual([old])
    expect(wholeGroupMatching(statement)).toHaveLength(3)
    expect(wholeGroupMatching({ ...statement, total: 12900 }).map(({ expenseId }) => expenseId)).toEqual([1, 4])
    expect(checkMath(withTicks(statement, [6, 1, 4])).matches).toBe(true)
    expect(wholeGroupMatching({ ...statement, total: 555 })).toEqual([])
  })

  it('points at lines that may be the same thing', () => {
    const order = { id: 1, caseId: 1, caseName: '林宅', site: '林宅', vendor: '大同磁磚', trade: '泥作', item: '地磚', note: '', orderedOn: '2026-12-01', expectedOn: '', arrivedOn: '2026-12-04' }
    expect(maybeRecorded([left], order)).toBe(left)
    expect(maybeRecorded([{ ...left, fromOrder: true }, { ...left, caseId: 2 }], order)).toBeUndefined()
    expect(maybeSameLine([tiles, left], 900)).toBe(left)
    expect(maybeSameLine([tiles, left], 12000)).toBeUndefined()
    expect(usualTrade({ lines: [left], orders: [{ ...order, trade: '油漆' }, { ...order, trade: '油漆' }] })).toBe('油漆')
  })

  it('opens last month while its statement is still arriving', () => {
    expect(statementMonth('2027-01-05')).toBe('2026-12')
    expect(statementMonth('2026-12-26')).toBe('2026-12')
  })

  it('asks about two names of what looks like one shop', () => {
    const shop = (name: string) => ({ name, names: [name], supplier: true, unpaid: 1, owed: 1, cases: 1, orders: 0, ticked: 0, started: false, paidSum: 0 })
    const vendors = [shop('大同磁磚'), shop('協成五金行'), shop('大同磁磚行')]
    expect(sameVendor(vendors, new Set())?.map(({ name }) => name)).toEqual(['大同磁磚', '大同磁磚行'])
    expect(sameVendor(vendors, new Set([['大同磁磚', '大同磁磚行'].sort().join('\n')]))).toBeNull()
  })
})
