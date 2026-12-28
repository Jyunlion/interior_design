import { describe, expect, it } from 'vitest'
import { boardOf, payableOf, payeeOf, payoutOf } from '../test/payouts.ts'
import { duePayables } from './expenses.ts'
import { chosenOf, dueText, firstChoice, nextWaiting, paidNotice, payeesWhen, stepOf, usualItems, whatFor } from './payouts.ts'

const ming = payeeOf('阿明', [payableOf(1, '阿明', 30000, '2026-12-23'), payableOf(2, '阿明', 12000, '2026-12-27', { caseId: 2, caseName: '林宅' }), payableOf(3, '阿明', 9000, '2027-01-08')])
const chen = payeeOf('陳師傅', [payableOf(4, '陳師傅', 50000, '2026-12-26')])
const store = payeeOf('特力屋', [payableOf(5, '特力屋', 800)])
const board = boardOf({ payees: [store, chen, ming] })

describe('who is due', () => {
  it('puts a person where their earliest due date is and leaves the undated for later', () => {
    expect(payeesWhen(board, 'now')).toEqual([ming])
    expect(payeesWhen(board, 'week')).toEqual([chen])
    expect(payeesWhen(board, 'later')).toEqual([store])
  })

  it('picks only what is due by today, the same money the income page calls due', () => {
    expect([...firstChoice(board)]).toEqual([1])
    const payables = board.payees.flatMap(({ items }) => items)
    for (const today of ['2026-12-22', '2026-12-23', '2026-12-26', '2026-12-27', '2027-01-08']) {
      const later = { ...board, today, weekEnd: '2027-01-10' }
      expect([...firstChoice(later)].sort(), today).toEqual(duePayables(payables, today).map(({ expenseId }) => expenseId).sort())
    }
  })

  it('offers what is due now, else what is due this week, else everything a person is owed', () => {
    expect([ming, chen, store].map((payee) => usualItems(payee, board).map(({ expenseId }) => expenseId))).toEqual([[1], [4], [5]])
  })

  it('starts from the people still waiting when a round is open', () => {
    expect([...firstChoice(boardOf({ payees: board.payees, payouts: [payoutOf(1, '陳師傅', chen.items)] }))]).toEqual([4])
  })

  it('counts one transfer per person, in the order shown', () => {
    expect(chosenOf(board, new Set([1, 2, 4]))).toEqual({
      people: 2,
      total: 92000,
      notDue: 62000,
      expenses: [
        { id: 1, amount: 30000 },
        { id: 2, amount: 12000 },
        { id: 4, amount: 50000 },
      ],
    })
  })

  it('says how late or how soon', () => {
    expect(dueText('2026-12-23', '2026-12-25')).toBe('已過 2 天')
    expect(dueText('2026-12-25', '2026-12-25')).toBe('今天到期')
    expect(dueText('2026-12-27', '2026-12-25')).toBe('12/27（日）到期')
    expect(dueText(undefined, '2026-12-25')).toBe('沒寫付款日')
  })

  it('sums up what the money is for', () => {
    expect(whatFor(ming.items)).toBe('2 案・水電・3 筆')
    expect(whatFor(chen.items)).toBe('王宅・水電')
  })
})

describe('where a round continues', () => {
  const paid = payoutOf(1, '阿明', ming.items, { paidAt: '2026-12-25T02:00:00Z', paidOn: '2026-12-25' })
  const waiting = payoutOf(2, '陳師傅', chen.items)
  const last = payoutOf(3, '特力屋', store.items)

  it('goes by what the server has recorded', () => {
    expect(stepOf(boardOf())).toBe('choose')
    expect(stepOf(boardOf({ payouts: [paid, waiting] }))).toBe('transfer')
    expect(stepOf(boardOf({ payouts: [paid] }))).toBe('tell')
  })

  it('follows what was asked only when it is possible', () => {
    expect(stepOf(boardOf({ payouts: [paid, waiting] }), 'tell')).toBe('tell')
    expect(stepOf(boardOf({ payouts: [waiting] }), 'tell')).toBe('transfer')
    expect(stepOf(boardOf({ payouts: [paid] }), 'choose')).toBe('choose')
  })

  it('comes back to the skipped ones last, in the order they were skipped', () => {
    const round = boardOf({ payouts: [paid, waiting, last] })
    expect(nextWaiting(round, null, [])?.id).toBe(2)
    expect(nextWaiting(round, null, [2])?.id).toBe(3)
    expect(nextWaiting(round, null, [3, 2])?.id).toBe(3)
    expect(nextWaiting(round, 3, [])?.id).toBe(3)
    expect(nextWaiting(boardOf({ payouts: [paid] }), 1, [])).toBeUndefined()
  })
})

it('writes one notice for the whole transfer and never says a cash payment was wired', () => {
  const items = ming.items.slice(0, 2)
  const wired = paidNotice(payoutOf(1, '阿明', items, { paidOn: '2026-12-25' }))
  expect(wired).toContain('以下款項已於 12/25 匯出，共 NT$ 42,000')
  expect(wired).toContain('王宅')
  expect(wired).toContain('林宅')
  const cash = paidNotice(payoutOf(1, '阿明', items, { paidOn: '2026-12-25', byCash: true }))
  expect(cash).toContain('現金')
  expect(cash).not.toContain('匯出')
})
