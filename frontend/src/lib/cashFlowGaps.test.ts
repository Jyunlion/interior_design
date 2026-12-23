import { describe, expect, it } from 'vitest'
import type { MissingCost, UndatedOutgoing } from '../api/types.ts'
import { missingByCase, undatedByCase, undatedTotal } from './cashFlowGaps.ts'

const undated = (overrides: Partial<UndatedOutgoing>): UndatedOutgoing => ({ caseId: 1, caseName: '林宅', trade: '木作', amount: 30000, reason: 'not_scheduled', ...overrides })
const missing = (overrides: Partial<MissingCost>): MissingCost => ({ caseId: 1, caseName: '林宅', trade: '油漆', materialsOnly: false, ...overrides })

describe('cash flow gaps', () => {
  it('groups undated spending by case and reason', () => {
    const list = [undated({}), undated({ trade: '', amount: 5000 }), undated({ trade: '泥作', amount: 2000, reason: 'visits_over' }), undated({ caseId: 2, caseName: '陳宅', trade: '鋁窗', reason: 'no_arrival_day' })]
    const cases = undatedByCase(list)
    expect(cases.map((c) => [c.caseName, c.amount, c.to])).toEqual([
      ['林宅', 37000, '/cases/1?tab=schedule'],
      ['陳宅', 30000, '/cases/2?tab=selections#material-orders'],
    ])
    expect(cases[0].lines.map((line) => line.replace(/\s|\u00a0/g, ' '))).toEqual(['還沒排進場：木作 NT$ 30,000、未分工種 NT$ 5,000', '進場日過了，報價成本還有剩：泥作 NT$ 2,000'])
    expect(undatedTotal(list)).toBe(67000)
  })

  it('separates unknown trades from missing materials', () => {
    expect(missingByCase([missing({}), missing({ trade: '窗簾' }), missing({ trade: '水電', materialsOnly: true })])).toEqual([
      { caseId: 1, caseName: '林宅', lines: ['沒填成本或工錢：油漆、窗簾', '缺材料費：水電'], amount: 0, to: '/cases/1?tab=expenses' },
    ])
  })
})
