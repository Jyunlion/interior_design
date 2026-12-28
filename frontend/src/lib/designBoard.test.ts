import { describe, expect, it } from 'vitest'
import type { Case, CaseClientTodo, CaseSummary, DesignBoardEntry, DesignStage, DesignStageStepKey, DesignStageStepState, Lead } from '../api/types.ts'
import { boardDeadline, boardGroups, boardHoldUp, boardMeanwhile, boardReminder, boardStep, boardWait } from './designBoard.ts'

const today = '2026-12-28'

const caseWith = (summary: Partial<CaseSummary> = {}) => ({ id: 7, name: '林宅', clientName: '林小姐', acceptedAt: null, archivedAt: null, finishOn: '', warranty: null, summary }) as Case

const lead = (extra: Partial<Lead> = {}): Lead => ({ kind: 'case', id: 7, name: '林宅', step: 'case_created', waitingFor: 'designer', idleDays: 3, stale: false, action: { kind: 'open_case' }, ...extra })

const todo = (extra: Partial<CaseClientTodo> = {}) => ({ kind: 'needs', targetId: 7, title: '需求清單', token: 'abc', overdue: false, waitingDays: 8, since: '2026-12-20T02:00:00Z', ...extra }) as CaseClientTodo

const entry = (extra: Partial<DesignBoardEntry> = {}): DesignBoardEntry => ({ case: caseWith(), group: 'designer', waitingFor: 'designer', days: 3, ...extra })

const stage = (key: DesignStageStepKey, state: DesignStageStepState): DesignStage => ({ steps: [{ key, state }] })

describe('design board', () => {
  it('groups cases in a fixed order and leaves empty groups out', () => {
    const groups = boardGroups([entry(), entry({ group: 'client' }), entry()])
    expect(groups.map(({ title, entries }) => [title, entries.length])).toEqual([['換你處理', 2], ['等業主', 1]])
  })

  it('answers the client first, then the next design step, then what was never sent', () => {
    const next = lead({ action: { kind: 'design_step' }, nextStep: { key: 'proposal', state: 'todo' } })
    const unsent = todo({ kind: 'outlets', unsent: true })
    expect(boardStep(entry({ case: caseWith({ listsAsked: ['outlets'] }), lead: next }), today)).toEqual({ text: '業主請你修改開關插座表', to: '/cases/7/outlets' })
    expect(boardStep(entry({ lead: next, unsent }), today)).toEqual({ text: '做設計提案', to: '/cases/7?tab=proposals' })
    expect(boardStep(entry({ lead: lead(), unsent }), today)).toEqual({ text: '還沒傳給業主：確認開關插座表', to: '/cases/7/outlets' })
  })

  it('extends an expired quote before anything new', () => {
    expect(boardStep(entry({ lead: lead({ step: 'quote_sent', expired: true, action: { kind: 'open_quote', targetId: 9 } }) }), today)).toMatchObject({ text: '先延長報價期限', to: expect.stringContaining('/quotes/9') })
  })

  it('opens a confirmed list that still has open rows before the next deadline', () => {
    const deadline = { kind: 'decide', on: '2027-01-10', name: '玄關 地磚' } as const
    expect(boardStep(entry({ signed: true, deadline, leftOpen: [{ kind: 'aircons', undecided: 1 }] }), today)).toEqual({ text: '冷氣配置表還有 1 項沒定', to: '/cases/7/aircons' })
    expect(boardStep(entry({ leftOpen: [{ kind: 'doors', undecided: 2 }, { kind: 'aircons', undecided: 1 }] }), today)).toMatchObject({ text: '室內門表還有 2 項沒定，另有 1 張表' })
  })

  it('opens the nearest deadline of a signed case with nothing else to do, or the case itself', () => {
    const deadline = { kind: 'decide', on: '2027-01-10', name: '玄關 地磚' } as const
    expect(boardStep(entry({ signed: true, deadline }), today)).toEqual({ text: '請業主選玄關 地磚', to: '/cases/7?tab=selections' })
    expect(boardStep(entry(), today)).toEqual({ text: '看案件', to: '/cases/7' })
  })

  it('names what the client still has to do and opens that document', () => {
    const client = { group: 'client', waitingFor: 'client' } as const
    expect(boardStep(entry({ ...client, waiting: todo(), waitingCount: 3 }), today)).toEqual({ text: '等業主確認需求清單，另有 2 件', to: '/cases/7/needs' })
    expect(boardStep(entry({ ...client, lead: lead({ step: 'estimate_sent' }) }), today)).toEqual({ text: '等業主看概算', to: '/cases/7/estimate' })
    expect(boardMeanwhile(entry({ ...client, lead: lead({ nextStep: { key: 'measure', state: 'todo' } }) }))).toEqual({ text: '可以先做：丈量現場', to: '/cases/7/measurements' })
    expect(boardMeanwhile(entry({ lead: lead({ nextStep: { key: 'measure', state: 'todo' } }) }))).toBeUndefined()
  })

  it('counts the days on whoever has the turn and marks a week', () => {
    expect(boardWait(entry({ idle: true, days: 7 }))).toEqual({ text: '7 天沒動', late: true })
    expect(boardWait(entry({ days: 2 }))).toEqual({ text: '等你 2 天', late: false })
    expect(boardWait(entry({ days: 0 })).text).toBe('業主今天回覆')
    expect(boardWait(entry({ waitingFor: 'client', days: 9 }))).toEqual({ text: '等業主 9 天', late: true })
    expect(boardWait(entry({ waitingFor: 'client', days: 0 })).text).toBe('今天才給業主')
  })

  it('writes the next deadline with the start of work', () => {
    const step = { kind: 'design_step', on: '2027-01-02', name: '平面配置' } as const
    expect(boardDeadline(entry({ deadline: step, startOn: '2027-02-01' }), today)).toEqual({ text: '1/2（六）平面配置，還有 5 天，2/1 開工', late: false })
    expect(boardDeadline(entry({ deadline: { ...step, on: '2026-12-26' } }), today)).toEqual({ text: '12/26（六）平面配置，過了 2 天', late: true })
    expect(boardDeadline(entry({ deadline: { kind: 'start', on: today }, startOn: today }), today)?.text).toBe('12/28（一）開工，今天')
    expect(boardDeadline(entry(), today)).toBeUndefined()
  })

  it('says why a case holds up the start', () => {
    const held = { kind: 'design', startOn: '2027-01-11', readyOn: '2027-01-27' } as const
    expect(boardHoldUp(entry({ holdUp: held }), today)).toEqual({ text: '1/11 要開工，照一般進度 1/27 才做完', to: '/cases/7?tab=design-steps' })
    expect(boardHoldUp(entry({ holdUp: { ...held, scheduled: true } }), today)?.text).toBe('1/11 要開工，照設計時程 1/27 才做完')
    expect(boardHoldUp(entry({ holdUp: { ...held, startOn: '2026-12-25' } }), today)?.text).toBe('12/25 就該開工，設計還沒做完')
    expect(boardHoldUp(entry({ holdUp: { ...held, startOn: '2026-12-25' }, stage: stage('quote', 'done') }), today)).toEqual({ text: '12/25 就該開工，報價還沒簽', to: '/cases/7?tab=quotes' })
    expect(boardHoldUp(entry({ holdUp: { kind: 'building' } }), today)?.text).toBe('師傅已經進場，報價還沒簽')
  })

  it('says a late material once, not again as a deadline', () => {
    const late = entry({ deadline: { kind: 'order', on: '2026-12-26', name: '玄關 地磚' }, holdUp: { kind: 'order', startOn: '2027-01-09', orderBy: '2026-12-26', name: '玄關 地磚', trade: '泥作' } })
    expect(boardHoldUp(late, today)?.text).toBe('玄關 地磚還沒訂：最晚 12/26 要訂，泥作 1/9 進場')
    expect(boardDeadline(late, today)).toBeUndefined()
  })

  it('offers the LINE reminder only while the client has the turn and can act', () => {
    const waiting = entry({ waitingFor: 'client', waiting: todo() })
    expect(boardReminder(waiting, today)).toMatchObject({ due: true, message: expect.stringContaining('/s/abc') })
    expect(boardReminder({ ...waiting, waiting: todo({ lastRemindedAt: '2026-12-27T02:00:00Z' }) }, today)?.due).toBe(false)
    const quote = todo({ kind: 'quote', waitingDays: 5 })
    expect([5, 7].map((days) => boardReminder({ ...waiting, waiting: quote, days }, today)?.due)).toEqual([false, true])
    expect(boardReminder({ ...waiting, waiting: todo({ token: '' }) }, today)).toBeUndefined()
    expect(boardReminder({ ...waiting, waiting: todo({ signFrom: '2026-12-30' }) }, today)).toBeUndefined()
    expect(boardReminder({ ...waiting, waitingFor: 'designer' }, today)).toBeUndefined()
  })
})
