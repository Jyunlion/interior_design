import { describe, expect, it } from 'vitest'
import type { CrewPayStage } from '../api/types.ts'
import { crewPayRest, crewPayTable, payTable, type PayTable } from './payTable.ts'

const stages: CrewPayStage[] = [
  { at: 'entry', percent: 30, amount: 30_503 },
  { at: 'finish', percent: 70, amount: 71_172 },
]
const plain = ({ rows, total }: PayTable) => [...rows, ...(total ? [total] : [])].map((row) => [row.label, row.amount, row.recorded, row.paid, row.owed])

describe('the table of what was agreed, recorded and paid', () => {
  it.each([
    ['nothing yet', 0, 0, [['進場 30%', 30_503, 0, 0, 30_503], ['完工 70%', 71_172, 0, 0, 71_172], ['合計', 101_675, 0, 0, 101_675]]],
    ['less recorded, not paid', 25_000, 0, [['進場 30%', 30_503, 25_000, 0, 30_503], ['完工 70%', 71_172, 0, 0, 71_172], ['合計', 101_675, 25_000, 0, 101_675]]],
    ['all recorded, the first not paid', 101_675, 76_675, [['進場 30%', 30_503, 30_503, 30_503, 0], ['完工 70%', 71_172, 71_172, 46_172, 25_000], ['合計', 101_675, 101_675, 76_675, 25_000]]],
    ['more than agreed', 105_000, 102_000, [['進場 30%', 30_503, 30_503, 30_503, 0], ['完工 70%', 71_172, 71_172, 71_172, 0], ['議定以外', 3_325, 3_325, 325, 3_000], ['合計', 105_000, 105_000, 102_000, 3_000]]],
  ])('%s', (_name, recorded, paid, want) => {
    const table = payTable({ label: '議定工錢', agreed: 101_675, stages, recorded, paid })
    expect(plain(table)).toEqual(want)
    for (const column of ['amount', 'recorded', 'paid', 'owed'] as const) {
      expect(table.rows.reduce((sum, row) => sum + row[column], 0)).toBe(table.total?.[column])
    }
  })

  it('is one line without a split, or when the split does not add up to the agreed pay', () => {
    expect(plain(payTable({ label: '議定工錢', agreed: 500, recorded: 100, paid: 0 }))).toEqual([['議定工錢', 500, 100, 0, 500]])
    expect(payTable({ label: '議定工錢', agreed: 500, stages, recorded: 100, paid: 0 }).rows).toHaveLength(1)
  })

  it('counts reported work for day labour and shows nothing without agreed pay', () => {
    const labor = { dayRate: 3_000, claimed: 4_000, direct: 1_000, recorded: 2_000, paid: 1_000, days: [{ workOn: '2026-12-14', workers: 2, note: '' }] }
    expect(plain(crewPayTable({ labor })!)).toEqual([['點工 2 工', 6_000, 2_000, 1_000, 5_000]])
    expect(crewPayRest({ labor })).toBe('已記帳包含設計師另外記的 NT$ 1,000・等設計師核對 NT$ 3,000・還可請 NT$ 1,000')
    expect(crewPayTable({ pay: null })).toBeNull()
    expect(crewPayRest({ pay: null })).toBe('')
  })
})
