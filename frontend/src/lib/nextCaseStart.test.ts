import { describe, expect, it } from 'vitest'
import type { DayBalance } from './cashPicture.ts'
import type { NextCase } from './nextCase.ts'
import { nextCaseItems } from './nextCase.ts'
import { startAdvice } from './nextCaseStart.ts'
import { addDays } from './schedule.ts'

const today = '2026-12-26'
const steady = [0, 100, 200, 300, 400, 500, 600, 700, 800, 900, 1000]

const plan: NextCase = {
  name: '新案子', row: null, caseId: null, total: 1000000, startOn: '2027-01-04', weeks: 4, costPercent: 70, sources: { cost: 'typed', weeks: 'typed', split: 'usual' }, basis: [], notBefore: null, finishMonth: null, on: true,
  installments: [{ name: '完工', sharePermille: 1000, atPermille: 1000, retentionMonths: 0 }],
  paid: { materialPermille: 0, crewPaid: steady, materialPaid: steady },
}

function balances(opening: number, changes: Record<string, number>): DayBalance[] {
  let balance = opening
  return Array.from({ length: 182 }, (_, index) => {
    const on = addDays(today, index)
    balance += changes[on] ?? 0
    return { on, moneyIn: 0, moneyOut: 0, balance, receives: null, studioCosts: [] }
  })
}

function adviceFor(opening: number, changes: Record<string, number>, change: Partial<NextCase> = {}, known = true) {
  const tried = { ...plan, ...change }
  const all = { ...changes }
  for (const { on, direction, amount } of nextCaseItems(tried, today)) {
    all[on] = (all[on] ?? 0) + (direction === 'in' ? amount : -amount)
  }
  const advice = startAdvice(tried, balances(opening, changes), balances(opening, all), known)
  return advice && { ...advice, text: advice.text.replaceAll('\u00a0', ' ') }
}

describe('when to start the next case', () => {
  const recovers = { '2027-01-20': -300000, '2027-03-10': 2000000 }

  it('names the first day from which the lowest point is the same as without the case', () => {
    const advice = adviceFor(100000, recovers)
    expect(advice?.text).toMatch(/^2\/\d+ 以後開工，缺口就和不接一樣。$/)
    expect(advice?.startOn).not.toBeNull()
    expect(adviceFor(100000, recovers, { startOn: advice?.startOn ?? '' })).toBeNull()
    expect(adviceFor(100000, recovers, { startOn: addDays(advice?.startOn ?? '', -1) })?.startOn).toBe(advice?.startOn)
    expect(adviceFor(400000, recovers)?.text).toContain('最低點就和不接一樣')
    expect(adviceFor(0, recovers, {}, false)?.text).toContain('最低點就和不接一樣')
  })

  it('never goes before the day the client wants, and says when the wished month is missed', () => {
    expect(adviceFor(100000, recovers, { notBefore: '2027-03-23', startOn: '2027-01-04' })?.startOn).toBe('2027-03-23')
    expect(adviceFor(100000, recovers, { finishMonth: '2027-02' })?.text).toContain('不過會做到 3 月，比客人想要的 2 月晚。')
    expect(adviceFor(100000, recovers, { notBefore: '2027-09-01' })).toBeNull()
  })

  it('offers the smallest gap when no day is as good, and says so when the planned day already is', () => {
    const always = adviceFor(1000000, { '2027-02-01': -900000, '2027-06-20': -90000 }, { costPercent: 150 })
    expect(always?.text).toMatch(/開工會差得少一點，最多差 NT\$|都不會比這天好/)
    expect(adviceFor(10000, {}, { startOn: addDays(today, 5), costPercent: 100 })?.text).toBe('4 個月內換哪天開工，都不會比這天好。')
  })

  it('stays quiet when the case already does no harm', () => {
    expect(adviceFor(100000, {}, { installments: [{ name: '簽約', sharePermille: 1000, atPermille: 0, retentionMonths: 0 }], startOn: today })).toBeNull()
  })
})
