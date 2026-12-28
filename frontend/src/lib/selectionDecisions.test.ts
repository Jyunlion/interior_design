import { describe, expect, it } from 'vitest'
import type { CaseClientTodo } from '../api/types.ts'
import { alertTiming } from './caseAlerts.ts'
import { clientTodoAlerts } from './caseAlertSources.ts'
import { canRemindTodo, remindersDue } from './clientTodoReminders.ts'
import { dueSelectionTiming, entryText, groupsWithoutDay, missesOnlyLeadTime, sharedDecideDay, suggestedDecideDay, whyNoDecideDay } from './selectionDecisions.ts'
import type { Selection, SelectionDecision } from '../api/types.ts'

const todo: CaseClientTodo = {
  kind: 'selections',
  title: '選材確認',
  count: 2,
  overdue: false,
  token: 's',
  targetId: 7,
  since: '2027-01-06T02:00:00Z',
  waitingDays: 1,
  decisions: [{ location: '客浴', item: '地磚', by: '2027-01-10' }],
}

describe('a selection with a day to decide', () => {
  it('can be reminded three days before that day, not only after three days of waiting', () => {
    expect(canRemindTodo(todo, '2027-01-06')).toBe(false)
    expect(canRemindTodo(todo, '2027-01-07')).toBe(true)
    expect(canRemindTodo(todo, '2027-01-20')).toBe(true)
    expect(canRemindTodo({ ...todo, since: undefined }, '2027-01-07')).toBe(false)
    expect(canRemindTodo({ ...todo, decisions: [{ location: '', item: '地磚', by: '', changedFrom: '2027-01-06' }] }, '2027-01-07')).toBe(false)
    expect(remindersDue([{ ...todo, lastRemindedAt: '2027-01-07T02:00:00Z' }], '2027-01-09')).toEqual([])
  })

  it('counts the dated ones in the case alert', () => {
    const [alert] = clientTodoAlerts([{ ...todo, decisions: [...(todo.decisions ?? []), { location: '', item: '門檻', by: '2027-01-12' }] }])
    expect(alert.note).toBe('2 項待選，客浴・地磚等 2 項要先決定')
    expect(clientTodoAlerts([{ ...todo, decisions: undefined }])[0]).toMatchObject({ note: '2 項待選', dueOn: undefined })
  })

  it('dates the case alert by the first day', () => {
    const [alert] = clientTodoAlerts([todo])
    expect(alert).toMatchObject({ key: 'client-selections-7', dueOn: '2027-01-10', note: '2 項待選，客浴・地磚要先決定' })
    expect(alertTiming(alert, '2027-01-07')).toBe('1/10（日）前')
  })
})

describe('the day the picker starts from', () => {
  const today = '2026-12-22'

  it('follows the schedule when it can', () => {
    expect(suggestedDecideDay({ ruleDay: '2027-01-10', crewStartsOn: '2027-01-27' }, today)).toBe('2027-01-10')
  })

  it('is a week from now, but three days before the crew comes and never in the past', () => {
    expect(suggestedDecideDay(null, today)).toBe('2026-12-29')
    expect(suggestedDecideDay({ crewStartsOn: '2027-02-01' }, today)).toBe('2026-12-29')
    expect(suggestedDecideDay({ crewStartsOn: '2026-12-28' }, today)).toBe('2026-12-25')
    expect(suggestedDecideDay({ ruleDay: '2026-12-10', crewStartsOn: '2026-12-23' }, today)).toBe(today)
  })

  it('takes the earliest day when several items are set at once', () => {
    const group = (decision: SelectionDecision) => ({ key: decision.trade ?? '', title: '', options: [{ decision } as Selection] })
    const open = group({ by: '', source: 'rule' })
    const tiles = group({ by: '', source: 'rule', trade: '泥作', crewStartsOn: '2026-12-28' })
    const left = groupsWithoutDay([open, tiles, group({ by: '', source: 'cleared' }), group({ by: '', source: 'rule', crewSupplied: true }), group({ by: '2027-01-02', source: 'rule' })])
    expect(left).toEqual([open, tiles])
    expect(sharedDecideDay(left, today)).toBe('2026-12-25')
  })

  it('asks for the lead time only when that is all that is missing', () => {
    const waiting: SelectionDecision = { by: '', source: 'rule', trade: '泥作', crewStartsOn: '2027-01-05' }
    expect(missesOnlyLeadTime(waiting)).toBe(true)
    expect(missesOnlyLeadTime({ ...waiting, crewStartsOn: undefined })).toBe(false)
    expect(missesOnlyLeadTime({ ...waiting, ruleDay: '2027-01-01' })).toBe(false)
    expect(missesOnlyLeadTime({ ...waiting, source: 'cleared' })).toBe(false)
    expect(missesOnlyLeadTime({ ...waiting, crewSupplied: true })).toBe(false)
  })
})

describe('soft furnishing without a crew', () => {
  it('waits for the placement day, not for a crew', () => {
    expect(entryText({ trade: '軟裝', placement: 'furniture' }, '2027-02-20')).toBe('擺場 2/20（六）')
    expect(entryText({ trade: '窗簾', placement: 'curtain_install' }, '2027-02-20')).toBe('窗簾安裝 2/20（六）')
    expect(entryText({ trade: '窗簾' }, '2027-02-20')).toBe('窗簾 2/20（六）進場')
    expect(dueSelectionTiming([{ name: '沙發', trade: '', placement: 'furniture', crewStartsOn: '2027-02-20', orderBy: '' }], '2027-02-15')).toBe('擺場 2/20（六），還沒填交期')
  })

  it('says the placement day is missing instead of a trade or a crew', () => {
    const missing: SelectionDecision = { by: '', source: 'rule' }
    expect(whyNoDecideDay({ ...missing, placement: 'furniture' })).toBe('還沒訂擺場日')
    expect(whyNoDecideDay({ ...missing, placement: 'furniture', crewStartsOn: '2027-02-20' })).toBe('還沒填交期')
    expect(whyNoDecideDay({ ...missing, trade: '泥作' })).toBe('還沒排泥作進場')
    expect(whyNoDecideDay(missing)).toBe('沒設工種')
  })
})
