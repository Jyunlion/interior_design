import { describe, expect, it } from 'vitest'
import type { CrewStatementClaim, CrewStatementEntry, CrewStatementShare } from '../api/types.ts'
import { statementGroups } from './crewStatement.ts'

const entry: CrewStatementEntry = { spentOn: '2026-12-01', trade: '木作', note: '尾款', amount: 10000, paid: false, paidOn: '', claimedOn: '', expectedPayOn: '' }
const claim: CrewStatementClaim = { caseName: '林宅', claimedOn: '2026-12-10', amount: 12000, description: '天花板', status: 'pending', returnReason: '', resubmitted: false }

const statement: CrewStatementShare['statement'] = {
  crewName: '阿木',
  cases: [
    { caseName: '林宅', entries: [{ ...entry, amount: 15000 }, { ...entry, amount: 40000, paid: true, paidOn: '2026-11-20' }], paid: 40000, unpaid: 15000 },
    { caseName: '陳宅', entries: [{ ...entry, amount: 7000, dueOn: '2027-01-05' }, { ...entry, amount: 3000, paid: true, paidOn: '2026-12-03' }], paid: 3000, unpaid: 7000 },
  ],
  paidTotal: 43000,
  unpaidTotal: 22000,
  claims: [claim, { ...claim, amount: 800 }, { ...claim, status: 'returned', returnReason: '少照片' }, { ...claim, status: 'returned', resubmitted: true }],
}

const groups = statementGroups(statement)
const group = (state: string) => groups.find((each) => each.state === state)

describe('statementGroups', () => {
  it('adds up to the totals the statement already had', () => {
    expect(group('paid')?.total).toBe(statement.paidTotal)
    expect(group('unpaid')?.total).toBe(statement.unpaidTotal)
    expect(group('pending')?.total).toBe(12800)
  })

  it('keeps every entry and claim in exactly one group, what the crew must fix first', () => {
    expect(groups.map(({ state, lines }) => [state, lines.length])).toEqual([['returned', 1], ['pending', 2], ['unpaid', 2], ['paid', 2], ['resent', 1]])
  })

  it('lists the money arriving first on top, the undated last, and the newest payment first', () => {
    expect(group('unpaid')?.lines.map(({ caseName, when }) => [caseName, when])).toEqual([['陳宅', '預計 1/5'], ['林宅', '']])
    expect(group('paid')?.lines.map(({ when }) => when)).toEqual(['12/3', '11/20'])
  })

  it('leaves out groups with nothing in them', () => {
    expect(statementGroups({ ...statement, cases: [], claims: [] })).toEqual([])
  })
})
