import { describe, expect, it } from 'vitest'
import type { CaseHabits, CashFlow, CashFlowItem, WorkloadRow } from '../api/types.ts'
import { cashOutlook, dayBalances } from './cashPicture.ts'
import { applyTrial, nextCaseKey } from './cashTrial.ts'
import { assumptionText, costOf, finishDay, laterText, nextCaseAnswer, nextCaseItems, planText, receipts, splitChoices, splitText, suggestedStart, weeksOf, withoutPlanOf, basisLines, weeksFrom } from './nextCase.ts'
import type { NextCase } from './nextCase.ts'
import { addDays } from './dateText.ts'

const today = '2026-12-26'
const steady = [0, 100, 200, 300, 400, 500, 600, 700, 800, 900, 1000]

const plan: NextCase = {
  name: '陳宅', row: 'case-5', caseId: 5, total: 1000000, startOn: '2027-01-04', weeks: 10, costPercent: 70, sources: { cost: 'typed', weeks: 'typed', split: 'usual' }, basis: [], notBefore: null, finishMonth: null, on: true,
  installments: [
    { name: '簽約', sharePermille: 300, atPermille: null, retentionMonths: 0 },
    { name: '中期', sharePermille: 600, atPermille: null, retentionMonths: 0 },
    { name: '保固金', sharePermille: 100, atPermille: null, retentionMonths: 6 },
  ],
  paid: { materialPermille: 400, crewPaid: steady, materialPaid: steady },
}

const sum = (items: CashFlowItem[], direction: 'in' | 'out') => items.filter((item) => item.direction === direction).reduce((all, { amount }) => all + amount, 0)

function flowOf(items: CashFlowItem[], days = 182): CashFlow {
  const until = addDays(today, days - 1)
  return { today, until, days, weeks: [{ start: today, end: until, items, confirmedIn: 0, estimatedIn: 0, confirmedOut: 0, estimatedOut: 0 }], confirmedIn: 0, estimatedIn: 0, confirmedOut: 0, estimatedOut: 0, notIncluded: [], undatedOut: [], missingCosts: [], balance: null }
}

const planned = (caseId: number, kind: CashFlowItem['kind'], amount: number): CashFlowItem => ({ on: '2027-01-10', originalOn: '2027-01-10', direction: 'in', kind, caseId, caseName: '', label: '第 1 期', amount, estimated: true, overdue: false })

const forecast = (flow: CashFlow, opening: number) => {
  const days = dayBalances(flow, opening, 'all')
  return { days, outlook: cashOutlook(days, flow, 'all') }
}

const answerFor = (opening: number, change: Partial<NextCase> = {}, before: CashFlowItem[] = [], known = true) => {
  const flow = flowOf(before)
  const tried = applyTrial(flow, [{ key: nextCaseKey, nextCase: { ...plan, ...change } }]).flow
  const { verdict, low, compared } = nextCaseAnswer(forecast(flow, opening), forecast(tried, opening), known)
  return `${verdict}${low}|${compared}`.replaceAll('\u00a0', ' ')
}

describe('a whole next case', () => {
  it('collects a week after asking, and the warranty money months after the finish', () => {
    expect(finishDay(plan)).toBe('2027-03-14')
    expect(receipts(plan, today).map(({ on, label, amount }) => [on, label, amount])).toEqual([
      ['2027-01-11', '簽約', 300000],
      ['2027-03-21', '中期', 600000],
      ['2027-09-14', '保固金', 100000],
    ])
  })

  it('asks for a signing installment before the start, but never before today or the installment before it', () => {
    const [signing, second] = plan.installments
    const early = { ...plan, installments: [{ ...signing, atPermille: -200 }, { ...second, atPermille: -300 }] }
    expect(receipts(early, today).map(({ originalOn }) => originalOn)).toEqual([addDays(plan.startOn, -14), addDays(plan.startOn, -14)].map((on) => (on < today ? today : on)))
  })

  it('pays every cent of the cost every two weeks and closes two weeks after the finish', () => {
    const items = nextCaseItems(plan, today)
    expect(sum(items, 'in')).toBe(1000000)
    expect(sum(items, 'out')).toBe(700000)
    expect(items.filter(({ kind }) => kind === 'material').reduce((all, { amount }) => all + amount, 0)).toBe(280000)
    const crew = items.filter(({ kind }) => kind === 'crew')
    expect(crew[0].on).toBe('2027-01-18')
    expect(crew.every(({ on }) => on <= addDays(finishDay(plan), 14))).toBe(true)
  })

  it('names one payment when past cases do not split crew from materials', () => {
    const items = nextCaseItems({ ...plan, paid: { ...plan.paid, materialPermille: 0 } }, today)
    expect(new Set(items.filter(({ direction }) => direction === 'out').map(({ label }) => label))).toEqual(new Set(['工錢和材料']))
  })

  it('says whether the money holds, the lowest day, how much is short and how it was before', () => {
    expect(answerFor(500000)).toBe('再接這案撐得住，最低 3/14 剩 NT$ 100,000|不接的話，最低 12/26 剩 NT$ 500,000。')
    expect(answerFor(0, { costPercent: 95 })).toMatch(/^再接這案撐不住，3\/14 最多差 NT\$ [\d,]+\|\d+\/\d+ 起不夠；不接的話，最低 12\/26 剩 NT\$ 0。$/)
    expect(answerFor(-10000, { costPercent: 95 })).toMatch(/^本來就不夠，接了差更多，/)
    expect(answerFor(0, {}, [], false)).toMatch(/^帳上就算是 0，再接這案也撐得住\||^帳上要有 NT\$ [\d,]+，再接這案才撐得住\|/)
  })

  it('does not count what a signed case already plans twice', () => {
    const flow = flowOf([planned(5, 'milestone', 300), planned(5, 'receivable', 50), planned(6, 'milestone', 900)])
    expect(withoutPlanOf(flow, null)).toBe(flow)
    expect(withoutPlanOf(flow, 5).weeks[0].items.map(({ caseId, kind }) => [caseId, kind])).toEqual([[5, 'receivable'], [6, 'milestone']])
    expect(withoutPlanOf(flow, 5).estimatedIn).toBe(950)
  })

  it('writes the assumptions and what falls after the picture', () => {
    expect(planText(plan)).toBe('1,000,000，1/4 開工，做 10 週')
    expect(assumptionText(plan)).toBe('成本占 70%，分 3 期 30/60/10')
    expect(splitText([1, 2, 3].map((index) => ({ sharePermille: index === 2 ? 334 : 333 })))).toBe('3 期平均')
    expect(laterText(nextCaseItems(plan, today), '2027-06-25')).toBe('6/25 以後還會收 100,000，圖上沒有。')
    expect(laterText(nextCaseItems(plan, today), '2027-12-31')).toBe('')
  })
})

describe('where the assumptions come from', () => {
  const habits: CaseHabits = { costPercent: 72, costCases: 4, weeks: 11, weekCases: 3, installments: [{ name: '簽約', sharePermille: 1000, atPermille: 0, retentionMonths: 0 }], installmentCases: 2, materialPermille: 300, crewPaid: steady, materialPaid: steady, paidCases: 3 }
  const none: CaseHabits = { ...habits, costPercent: 80, costCases: 0, weeks: 12, weekCases: 0, installments: [], installmentCases: 0, paidCases: 0 }
  const row: WorkloadRow = { kind: 'case', id: 5, name: '陳宅', stage: 'lead', offer: { basis: 'quote', total: 1000, cost: 650, installments: [{ name: '訂金', amount: 400, retentionMonths: 0 }, { name: '尾款', amount: 600, retentionMonths: 0 }] } }

  it('uses the quote first, then the finished cases, then the target margin', () => {
    expect(costOf(habits, row.offer)).toEqual({ percent: 65, from: 'offer' })
    expect(basisLines(habits, { cost: costOf(habits).from, weeks: weeksFrom(habits), split: 'cases' })).toEqual(['成本：照你做完的 4 案', '週數、付款時間：照你做完的 3 案', '分期：照你做完的 2 案'])
    expect(basisLines(none, { cost: costOf(none).from, weeks: weeksFrom(none), split: 'usual' })).toEqual(['成本：用目標毛利 20% 推，舊案支出沒記齊', '週數：先抓 12 週，舊案還不夠', '分期：常見的分法', '付款時間：先當每兩週付一次'])
    expect(basisLines({ ...none, paidCases: 9, weekCases: 9 }, { cost: 'target', weeks: 'cases', split: 'offer' })).toEqual(['成本：用目標毛利 20% 推，舊案支出沒記齊', '週數、付款時間：照你做完的 9 案', '分期：照這份報價填的'])
    expect(splitChoices(habits, row.offer).slice(0, 2).map(({ label }) => label)).toEqual(['照報價 2 期 40/60', '你常用的 1 期 100'])
    expect(splitChoices(none)[0].installments).toHaveLength(4)
  })

  it('starts on the known day, or in time for the month the client wants', () => {
    expect(suggestedStart({ ...row, buildFrom: '2026-12-01' }, 10, today)).toBe(today)
    expect(suggestedStart({ ...row, finishMonth: '2027-04' }, 10, today)).toBe('2027-02-20')
    expect(suggestedStart(row, 10, today)).toBeNull()
    expect(weeksOf({ buildFrom: '2027-01-01', buildTo: '2027-01-15' }, 12)).toBe(3)
    expect(weeksOf({}, 12)).toBe(12)
  })
})
