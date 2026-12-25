import { describe, expect, it } from 'vitest'
import type { CashFlow, CashFlowItem, CashFlowWeek } from '../api/types.ts'
import { weekBalances, type CashFlowMode } from './cashFlow.ts'
import { cashOutlook, dayBalances } from './cashPicture.ts'
import { applyTrial, changeOf, changeText, nearestMoneyDay, quickMoves, trialDifference, withChange, type TrialChange, type TrialEntry } from './cashTrial.ts'

const item = (on: string, direction: 'in' | 'out', amount: number, overrides: Partial<CashFlowItem> = {}): CashFlowItem => ({
  on, originalOn: on, direction, amount, kind: direction === 'in' ? 'receivable' : 'payable', estimated: false, overdue: false, caseId: 1, caseName: '林宅', label: '第 1 期', ...overrides,
})

const totals = (items: CashFlowItem[]) => {
  const sum = (direction: 'in' | 'out', estimated: boolean) => items.filter((i) => i.direction === direction && i.estimated === estimated).reduce((total, { amount }) => total + amount, 0)
  return { confirmedIn: sum('in', false), estimatedIn: sum('in', true), confirmedOut: sum('out', false), estimatedOut: sum('out', true) }
}

const week = (start: string, end: string, items: CashFlowItem[]): CashFlowWeek => ({ start, end, items, ...totals(items) })

const weeks = [
  week('2026-12-07', '2026-12-13', [item('2026-12-09', 'in', 100, { milestoneId: 7 }), item('2026-12-10', 'out', 300), item('2026-12-10', 'out', 40), item('2026-12-12', 'in', 400, { milestoneId: 8, label: '第 2 期' })]),
  week('2026-12-14', '2026-12-20', [item('2026-12-16', 'in', 350, { kind: 'milestone', estimated: true, milestoneId: 9, label: '第 3 期' }), item('2026-12-16', 'out', 500, { kind: 'crew', estimated: true, label: '木作' })]),
  week('2026-12-21', '2026-12-27', [item('2026-12-22', 'out', 60, { kind: 'studio_cost', studioCostId: 3, caseId: 0, caseName: '', label: '房租' })]),
]

const flow: CashFlow = {
  today: '2026-12-09',
  until: '2026-12-27',
  days: 19,
  weeks,
  ...totals(weeks.flatMap(({ items }) => items)),
  notIncluded: [
    { direction: 'in', kind: 'milestone', reason: 'after_window', on: '2027-03-10', caseId: 1, caseName: '林宅', label: '驗收款', amount: 900, milestoneId: 10 },
    { direction: 'in', kind: 'archived_case', reason: 'archived', caseId: 3, caseName: '王宅', label: '2 期還沒收', amount: 80 },
  ],
  undatedOut: [{ caseId: 1, caseName: '林宅', trade: '泥作', amount: 35, reason: 'not_scheduled' }],
  missingCosts: [],
  balance: null,
}

const entryOf = (title: string, from = flow): TrialEntry => {
  const found = [...applyTrial(from, []).entries.values()].find((entry) => entry.title === title)
  if (!found) {
    throw new Error(title)
  }
  return found
}
const forecast = (changes: TrialChange[], mode: CashFlowMode = 'all', opening = 500) => {
  const tried = applyTrial(flow, changes).flow
  const days = dayBalances(tried, opening, mode)
  return { days, outlook: cashOutlook(days, tried, mode), rows: weekBalances(tried.weeks, opening, mode), flow: tried }
}
const move = (title: string, on: string | null, amount?: number) => changeOf(entryOf(title), on, amount ?? entryOf(title).baseAmount)
const differenceOf = (changes: TrialChange[], mode: CashFlowMode = 'all', opening = 500, known = true) => trialDifference(forecast([], mode, opening), forecast(changes, mode, opening), known).replace(/\u00a0/g, ' ')

describe('cash flow trial', () => {
  it('is the original when nothing is changed', () => {
    expect(applyTrial(flow, []).flow).toEqual(flow)
    expect(applyTrial(flow, []).changed).toEqual([])
    expect(applyTrial(flow, [move('林宅・第 2 期', '2026-12-12')]).flow).toEqual(flow)
    expect(differenceOf([])).toBe('和原本一樣')
  })

  it('keeps the weeks, the picture and the totals in agreement', () => {
    const changes = [
      move('林宅・第 2 期', '2026-12-19', 380),
      move('林宅・木作', '2026-12-09'),
      move('林宅・第 3 期', null),
      move('林宅・泥作', '2026-12-20'),
      move('林宅・驗收款', '2026-12-27'),
      { key: 'added/1', on: '2026-12-15', amount: 70, added: { direction: 'in' as const, label: '新案' } },
    ]
    for (const mode of ['all', 'confirmed'] as const) {
      const { rows, days, flow: tried } = forecast(changes, mode)
      expect(rows.map(({ balance }) => balance)).toEqual(rows.map(({ week: { end } }) => days.find(({ on }) => on === end)?.balance))
      const { confirmedIn, estimatedIn, confirmedOut, estimatedOut } = tried
      expect(days.at(-1)?.balance).toBe(500 + confirmedIn - confirmedOut + (mode === 'all' ? estimatedIn - estimatedOut : 0))
    }
    const { flow: tried } = forecast(changes)
    expect(tried).toMatchObject({ confirmedIn: 100 + 380 + 900 + 70, estimatedIn: 0, confirmedOut: 300 + 40 + 60 + 35, estimatedOut: 500 })
    expect(tried.notIncluded.map(({ label }) => label)).toEqual(['2 期還沒收'])
    expect(tried.undatedOut).toEqual([])
    expect(flow.weeks[0].items).toHaveLength(4)
  })

  it('tells two records with the same name and day apart', () => {
    const twins = [...applyTrial(flow, []).entries.values()].filter(({ title, item: { direction } }) => title === '林宅・第 1 期' && direction === 'out')
    expect(new Set(twins.map(({ key }) => key)).size).toBe(2)
    const tried = applyTrial(flow, [changeOf(twins[1], null, 40)])
    expect(tried.flow.confirmedOut).toBe(flow.confirmedOut - 40)
  })

  it('leaves out what moves past the last day, and drops a change once the record itself says the same', () => {
    const later = move('林宅・第 2 期', '2027-01-20')
    const { flow: tried, changed } = applyTrial(flow, [later])
    expect(tried.confirmedIn).toBe(flow.confirmedIn - 400)
    expect(changeText(changed[0], flow, 'all')).toMatch(/12\/12 → (2027\/)?1\/20 收；超出 60 天，圖上沒有/)
    const rescheduled = { ...flow, weeks: [{ ...weeks[0], items: weeks[0].items.map((i) => (i.milestoneId === 8 ? { ...i, on: '2026-12-13', originalOn: '2026-12-13' } : i)) }] }
    expect(applyTrial(rescheduled, [move('林宅・第 2 期', '2026-12-13')]).changed).toEqual([])
    expect(applyTrial({ ...flow, weeks: [] }, [later]).changed).toEqual([])
  })

  it('counts a moved estimate only with estimates, and what the designer dated herself always', () => {
    const estimate = move('林宅・第 3 期', '2026-12-10')
    expect(differenceOf([estimate], 'confirmed')).toBe('和原本一樣')
    expect(changeText(applyTrial(flow, [estimate]).changed[0], flow, 'confirmed')).toContain('「只看確定」不算')
    expect(forecast([move('林宅・泥作', '2026-12-10')], 'confirmed').flow.confirmedOut).toBe(flow.confirmedOut + 35)
  })

  it('says the difference in one sentence', () => {
    expect(differenceOf([move('林宅・第 2 期', '2026-12-19')], 'all', 0)).toBe('最低點少 150，一樣 12/10 起不夠')
    expect(differenceOf([move('林宅・第 2 期', '2026-12-19')], 'all', 260)).toBe('最低點少 150，12/16 起不夠')
    expect(differenceOf([move('林宅・第 1 期', '2026-12-16')], 'all', 260)).toBe('最低點少 100，12/10 起不夠')
    expect(differenceOf([move('林宅・木作', '2026-12-23')], 'all', 0)).toMatch(/^最低點不變/)
    expect(differenceOf([move('林宅・木作', null)], 'all', 0)).toBe('最低點不變，到 12/27 多 500')
    expect(differenceOf([move('林宅・第 1 期', '2026-12-09', 340)], 'all', 0)).toBe('最低點多 240，不會不夠了')
    expect(differenceOf([move('林宅・第 1 期', '2026-12-09', 90)], 'all', 0, false)).toBe('最低點少 10')
  })

  it('never offers a day before today', () => {
    expect(quickMoves(entryOf('林宅・第 3 期'), flow.today)).toEqual([
      { label: '早一週', on: '2026-12-09' },
      { label: '晚一週', on: '2026-12-23' },
      { label: '晚兩週', on: '2026-12-30' },
      { label: '不收了', on: null },
    ])
    expect(quickMoves(entryOf('林宅・第 2 期'), flow.today)[0]).toEqual({ label: '今天收', on: '2026-12-09' })
    expect(quickMoves(entryOf('林宅・第 1 期'), flow.today).map(({ label }) => label)).toEqual(['晚一週', '晚兩週', '不收了'])
    expect(quickMoves(entryOf('王宅・2 期還沒收'), flow.today)[1]).toEqual({ label: '兩週後', on: '2026-12-23' })
  })

  it('changes a record once however often it is tried', () => {
    const first = move('林宅・第 2 期', '2026-12-19')
    expect(withChange([first], move('林宅・第 2 期', '2026-12-26'))).toEqual([{ key: first.key, on: '2026-12-26' }])
  })

  it('leads from a record to where it can be done', () => {
    expect(entryOf('林宅・第 2 期').lead).toEqual({ to: '/cases/1?tab=payments#payment-8', label: '提醒業主或改期限' })
    expect(entryOf('林宅・泥作').lead).toEqual({ to: '/cases/1?tab=schedule', label: '看排程與工錢' })
  })

  it('finds the money day near a finger', () => {
    const { days } = forecast([])
    expect(nearestMoneyDay(days, 6)).toBe(7)
    expect(nearestMoneyDay(days, 2)).toBe(1)
    expect(nearestMoneyDay(days, 17)).toBe(17)
  })
})
