import { describe, expect, it } from 'vitest'
import type { ClientTodo, ShareMoney, ShareMoneyLine } from '../api/types.ts'
import { clientTodoEntries } from './clientTodoList.ts'
import { groupTodos, restHeading, restWhen, urgentHeading } from './todoGroups.ts'

const today = '2026-12-22'

function todo(patch: Partial<ClientTodo>): ClientTodo {
  return { kind: 'drawing', title: '平面圖', overdue: false, ...patch }
}

const entriesOf = (...todos: ClientTodo[]) => clientTodoEntries(todos, [], [], today)
const keys = (todos: ClientTodo[], money?: ShareMoney) => {
  const { urgent, rest } = groupTodos(entriesOf(...todos), today, money)
  return [urgent.map(({ key }) => key), rest.map(({ key }) => key)]
}

function moneyWith(...tokens: string[]): ShareMoney {
  const section = { total: 0, paid: 0, remaining: 0 }
  const lines = tokens.map((token) => ({ name: token, token, amount: 100, paidAmount: 0, status: 'requested' }) as unknown as ShareMoneyLine)
  return { construction: { ...section, lines }, designFees: { ...section, lines: [] }, advances: { ...section, lines: [] } } as unknown as ShareMoney
}

describe('groupTodos', () => {
  it('lifts out what is past, today or tomorrow and what holds up the work, two at most', () => {
    const tomorrow = todo({ kind: 'task', id: 1, dueOn: '2026-12-23' })
    const later = todo({ kind: 'task', id: 2, dueOn: '2026-12-24' })
    const change = todo({ kind: 'change_order', token: 'c' })
    const passed = todo({ kind: 'selections', token: 's', decisions: [{ location: '', item: '磁磚', by: '2026-12-18' }] })
    expect(keys([later, change, tomorrow])).toEqual([['task-1', 'change_order-c'], ['task-2']])
    expect(keys([later, change, tomorrow, passed])).toEqual([['selections-s', 'task-1'], ['task-2', 'change_order-c']])
    expect(keys([todo({ token: 'd' }), todo({ kind: 'feedback' })])).toEqual([[], ['drawing-d', 'feedback-1']])
  })

  it('puts the change order a crew stopped for before everything else', () => {
    const passed = todo({ kind: 'task', id: 1, dueOn: '2026-12-18', overdue: true })
    const other = todo({ kind: 'change_order', token: 'a', dueOn: '2026-12-19', overdue: true })
    const stopped = todo({ kind: 'change_order', token: 'b', dueOn: '2027-01-20', stopsWork: true })
    expect(keys([passed, other, stopped])[0]).toEqual(['change_order-b', 'task-1'])
    const visit = { id: 5, title: '丈量', startsOn: today } as never
    expect(clientTodoEntries([stopped], [visit], [], today).map(({ key }) => key)).toEqual(['change_order-b', 'appointment-5'])
  })

  it('leaves a contract that cannot be signed yet in the row', () => {
    expect(keys([todo({ kind: 'construction_contract', token: 'c', signFrom: '2027-01-02' })])).toEqual([[], ['construction_contract-c']])
    expect(keys([todo({ kind: 'construction_contract', token: 'c', signFrom: today })])).toEqual([['construction_contract-c'], []])
  })

  it('keeps a bill in the amounts due only, unless its day has come or its report was not found', () => {
    const bill = todo({ kind: 'payment', token: 'p', dueOn: '2027-01-05' })
    expect(keys([bill], moneyWith('p'))).toEqual([[], []])
    expect(keys([bill], moneyWith('other'))).toEqual([[], ['payment-p']])
    expect(keys([{ ...bill, dueOn: '2026-12-20', overdue: true }], moneyWith('p'))).toEqual([['payment-p'], []])
    expect(keys([{ ...bill, dismissedReport: { amount: 100 } as never }], moneyWith('p'))).toEqual([['payment-p'], []])
  })
})

describe('the row', () => {
  const drawing = todo({ token: 'd' })
  const dated = todo({ kind: 'client_item', id: 3, dueOn: '2026-12-31' })

  it('says how many there are, whether to decide or to do, and the nearest day', () => {
    expect(restHeading(entriesOf(drawing, todo({ kind: 'needs', token: 'n' }), todo({ kind: 'feedback' })))).toBe('有 2 件想請您決定')
    expect(restHeading(entriesOf(drawing, dated))).toBe('有 2 件想請您處理')
    expect(restHeading(entriesOf(todo({ kind: 'feedback' })))).toBe('有空再看')
    expect(restHeading([])).toBe('都處理好了，謝謝您')
    expect(restWhen(entriesOf(drawing, dated), today)).toBe('最近 12/31（四）')
    expect(restWhen(entriesOf(drawing), today)).toBe('')
  })

  it('counts the ones whose day has passed when more than two have', () => {
    expect(restWhen(entriesOf(dated, { ...dated, id: 4, dueOn: '2026-12-20', overdue: true }), today)).toBe('1 件請儘快，最近 12/31（四）')
  })

  it('introduces the lifted ones', () => {
    expect(urgentHeading(entriesOf(dated))).toBe('請先看這件')
    expect(urgentHeading(entriesOf(dated, drawing))).toBe('請先看這 2 件')
  })
})
