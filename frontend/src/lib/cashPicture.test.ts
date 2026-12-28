import { describe, expect, it } from 'vitest'
import type { CashFlowItem, CashFlowWeek } from '../api/types.ts'
import { weekBalances } from './cashFlow.ts'
import { areaShape, balanceLine, balanceScale, cashOutlook, collectable, collectNote, dayBalances, dipWithin, rescueBy, rescueText } from './cashPicture.ts'

const item = (on: string, direction: 'in' | 'out', amount: number, overrides: Partial<CashFlowItem> = {}): CashFlowItem => ({
  on, originalOn: on, direction, amount, kind: direction === 'in' ? 'receivable' : 'payable', estimated: false, overdue: false, caseId: 1, caseName: '林宅', label: '第 1 期', ...overrides,
})

const week = (start: string, end: string, items: CashFlowItem[]): CashFlowWeek => {
  const sum = (direction: 'in' | 'out', estimated: boolean) => items.filter((i) => i.direction === direction && i.estimated === estimated).reduce((total, { amount }) => total + amount, 0)
  return { start, end, items, confirmedIn: sum('in', false), estimatedIn: sum('in', true), confirmedOut: sum('out', false), estimatedOut: sum('out', true) }
}

const flowOf = (...weeks: CashFlowWeek[]) => ({ today: '2026-12-09', days: 19, weeks })

const flow = flowOf(
  week('2026-12-07', '2026-12-13', [item('2026-12-09', 'in', 100), item('2026-12-10', 'out', 300), item('2026-12-12', 'in', 400)]),
  week('2026-12-14', '2026-12-20', [item('2026-12-16', 'in', 50, { kind: 'billing_ready', estimated: true }), item('2026-12-16', 'out', 500, { kind: 'crew', estimated: true })]),
  week('2026-12-21', '2026-12-27', []),
)
const text = (value: string) => value.replace(/\s/g, ' ')

describe('daily balance', () => {
  it('ends every week on the same balance as the week list', () => {
    for (const mode of ['all', 'confirmed'] as const) {
      const days = dayBalances(flow, 1000, mode)
      expect(days).toHaveLength(19)
      expect(weekBalances(flow.weeks, 1000, mode).map((row) => row.balance)).toEqual(['2026-12-13', '2026-12-20', '2026-12-27'].map((on) => days.find((day) => day.on === on)?.balance))
    }
  })

  it('finds the first short day, the lowest day and where estimates start', () => {
    const days = dayBalances(flow, 0, 'all')
    expect(cashOutlook(days, flow, 'all')).toEqual({ firstShort: 1, lowest: 7, estimatedFrom: 7 })
    expect(days[7]).toEqual({ on: '2026-12-16', moneyIn: 50, moneyOut: 500, balance: -250, receives: 'estimated', studioCosts: [] })
    const confirmed = dayBalances(flow, 200, 'confirmed')
    expect(cashOutlook(confirmed, flow, 'confirmed')).toEqual({ firstShort: null, lowest: 1, estimatedFrom: null })
  })

  it('flags a week that dips below zero but ends above it', () => {
    const days = dayBalances(flow, 0, 'all')
    expect(dipWithin(flow.weeks[0], days, 200)).toMatchObject({ on: '2026-12-10', balance: -200 })
    expect(dipWithin(flow.weeks[1], days, -250)).toBeNull()
    expect(dipWithin(flow.weeks[0], dayBalances(flow, 200, 'all'), 400)).toBeNull()
  })
})

describe('what would help', () => {
  it('lists installments to request and to chase, biggest then soonest', () => {
    const listed = collectable(
      flowOf(
        week('2026-12-07', '2026-12-13', [
          item('2026-12-12', 'in', 100, { label: '晚的' }),
          item('2026-12-09', 'in', 100, { label: '早的' }),
          item('2026-12-09', 'in', 70, { kind: 'retention', label: '保留款' }),
          item('2026-12-11', 'in', 900, { kind: 'retention', label: '還沒到期' }),
          item('2026-12-09', 'in', 20, { kind: 'deposit', label: '押金' }),
          item('2026-12-16', 'in', 800, { kind: 'billing_ready', label: '可以請' }),
          item('2026-12-16', 'in', 999, { kind: 'milestone', label: '還不能請' }),
          item('2026-12-09', 'out', 999),
        ]),
      ),
    )
    expect(listed.map(({ label }) => label)).toEqual(['可以請', '早的', '晚的', '保留款', '押金'])
    expect(listed.map(collectNote)).toEqual(['可以請款，約一週後收', '已請款，12/9 前付', '已請款，12/12 前付', '可以請款，保留款到期', '押金該退了，原預計 12/9'])
    expect(collectNote(item('2026-12-09', 'in', 1, { overdue: true, originalOn: '2026-12-01' }))).toBe('逾期，原應 12/1 收')
  })

  it('does not lean on money that is long overdue until it is collected', () => {
    const late = flowOf(week('2026-12-07', '2026-12-13', [item('2026-12-10', 'out', 300)]), week('2026-12-21', '2026-12-27', [item('2026-12-23', 'in', 500, { estimated: true, overdue: true, longOverdueDays: 39, originalOn: '2026-10-31' })]))
    for (const mode of ['all', 'confirmed'] as const) {
      const days = dayBalances(late, 0, mode)
      const items = collectable(late)
      expect(cashOutlook(days, late, mode).firstShort).toBe(1)
      expect(rescueBy(days, items, 1, mode)).toEqual({ short: 300, left: 0 })
      expect(weekBalances(late.weeks, 0, mode).map((row) => row.balance)).toEqual(mode === 'all' ? [-300, 200] : [-300, -300])
      expect(items.map(collectNote)).toEqual(['逾期 39 天，原應 10/31 收'])
    }
  })

  const verdict = (opening: number, mode: 'all' | 'confirmed') => {
    const days = dayBalances(flow, opening, mode)
    const { firstShort } = cashOutlook(days, flow, mode)
    const items = collectable(flow)
    return text(rescueText(rescueBy(days, items, firstShort ?? 0, mode), items, days[firstShort ?? 0].on, flow.today))
  }

  it('never counts money twice when saying whether it covers the gap', () => {
    expect(verdict(0, 'confirmed')).toBe('12/10 前全部收到，就補得回來。')
    expect(verdict(0, 'all')).toBe('圖上已經算進這些錢，全部收到，最多還是差 NT$ 250。')
    expect(verdict(-250, 'confirmed')).toBe('今天全部收到，就補得回來。')
    expect(verdict(-600, 'confirmed')).toBe('今天全部收到，最多還差 NT$ 350。')
    expect(rescueText({ short: 10, left: 10 }, [], '2026-12-10', '2026-12-09')).toBe('現在沒有可以請款或該催的款項。')
  })
})

describe('drawing', () => {
  it('steps from the opening balance and splits the area at zero', () => {
    const days = dayBalances(flowOf(week('2026-12-07', '2026-12-13', [item('2026-12-10', 'out', 200)])), 100, 'all').slice(0, 2)
    const scale = balanceScale(days, 100)
    expect(scale).toEqual({ top: 100, bottom: -100 })
    expect(balanceLine(days, 100, scale, 0, 1)).toBe('M0 0V0H1')
    expect(balanceLine(days, 100, scale, 1, 2)).toBe('M1 0V100H2')
    expect(balanceLine(days, 100, scale, 2, 2)).toBe('')
    expect(areaShape(days, scale, 'above')).toBe('polygon(0% 50%, 0% 0%, 50% 0%, 50% 50%, 100% 50%, 100% 50%)')
    expect(areaShape(days, scale, 'below')).toBe('polygon(0% 50%, 0% 50%, 50% 50%, 50% 100%, 100% 100%, 100% 50%)')
    expect(balanceScale([], 0)).toEqual({ top: 1, bottom: 0 })
  })
})
