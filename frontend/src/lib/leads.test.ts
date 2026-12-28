import { describe, expect, it } from 'vitest'
import type { Appointment, Lead, LeadActionKind } from '../api/types.ts'
import { leadAction, leadNextText } from './leadActions.ts'
import { answeredIntakeIds, leadDetails, leadIdleText, leadYearText, nextLeadMeeting, staleLeads } from './leads.ts'

const base: Lead = {
  kind: 'case', id: 7, name: '林宅', clientName: '林小姐', step: 'measured', waitingFor: 'designer', idleDays: 3, stale: false, action: { kind: 'design_step' }, nextStep: { key: 'agreement', state: 'todo' },
}

const answered: Lead = { ...base, kind: 'intake', id: 4, name: '王小姐', step: 'intake_submitted', nextStep: undefined, action: { kind: 'create_case', targetId: 4 } }

describe('lead actions', () => {
  it('links every designer step to the screen that does it', () => {
    const screens: [LeadActionKind, string][] = [
      ['open_agreement', '/design-agreements/5'],
      ['open_proposal', '/proposals/5'],
      ['open_quote', '/quotes/5?case=7'],
      ['open_case', '/cases/7'],
      ['answer_client', '/cases/7?tab=changes'],
    ]
    for (const [kind, to] of screens) {
      expect(leadAction({ ...base, action: { kind, targetId: 5 } })).toMatchObject({ to })
    }
    expect(leadAction({ ...base, step: 'quote_sent', expired: true, action: { kind: 'open_quote', targetId: 5 } })).toMatchObject({ label: '先延長報價期限' })
    expect(leadAction({ ...base, step: 'agreement_sent', expired: true, action: { kind: 'open_agreement', targetId: 5 } })).toEqual({ label: '先延長委託單期限', to: '/design-agreements/5' })
    expect(leadAction({ ...answered, metOn: '2026-12-20' })).toEqual({ label: '建立案件', to: '/cases/new?intake=4' })
  })

  it('opens what the client answered, not only the questions', () => {
    const answer = (about: Lead['action']['about']) => leadAction({ ...base, step: 'quote_sent', action: { kind: 'answer_client', about } })
    expect(answer('needs')).toEqual({ label: '看業主回覆的需求清單', to: '/cases/7/needs' })
    expect(answer('aircons')).toEqual({ label: '看業主回覆的冷氣配置表', to: '/cases/7/aircons' })
    expect(answer('appointments')).toEqual({ label: '回覆業主改時間', to: '/cases/7?tab=schedule' })
    expect(answer('item_sizes')).toEqual({ label: '看業主改的尺寸', to: '/cases/7?tab=selections#item-sizes' })
    expect(answer('selections')).toEqual({ label: '補新的選材', to: '/cases/7?tab=selections' })
  })

  it('asks for a meeting first, prepares it once arranged and makes the case after it', () => {
    const ask = leadAction(answered)
    expect(ask).toMatchObject({ label: 'LINE 約見面', records: false })
    expect('message' in ask && ask.message).toMatch(/^王小姐您好，謝謝您填了需求調查/)
    expect(leadAction({ ...answered, waitingFor: 'client', nextAppointment: { startsOn: '2026-12-28', startsAt: '14:00', title: '見面' } })).toEqual({ label: '準備見面要問的', to: '/cases/new?intake=4&then=first-meeting' })
    expect(leadNextText(answered)).toBe('約見面')
    expect(leadNextText({ ...answered, metOn: '2026-12-20' })).toBe('建立案件')
  })

  it('goes on with the design step of the case page in the same words', () => {
    const step = (nextStep: Lead['nextStep'], extra: Partial<Lead> = {}) => leadAction({ ...base, ...extra, nextStep })
    expect(step({ key: 'agreement', state: 'todo' })).toEqual({ label: '準備設計委託單', to: '/cases/7?tab=design-agreement' })
    expect(step({ key: 'agreement', state: 'draft', targetId: 5 })).toEqual({ label: '把設計委託單傳給業主', to: '/design-agreements/5' })
    expect(step({ key: 'measure', state: 'todo' })).toEqual({ label: '丈量現場', to: '/cases/7/measurements' })
    expect(step({ key: 'meet', state: 'todo', on: '2026-12-28' }, { intakeAnswered: true })).toEqual({ label: '12/28 見面，看還要問的問題', to: '/cases/7/first-meeting' })
  })

  it('opens the case when the case page has no next step either', () => {
    expect(leadAction({ ...base, nextStep: undefined, action: { kind: 'open_case' } })).toEqual({ label: '看要處理的事', to: '/cases/7' })
    expect(leadAction({ ...base, waitingFor: 'client', nextStep: undefined, action: { kind: 'open_case' } })).toEqual({ label: '看案件', to: '/cases/7' })
  })

  it('reuses the reminder texts and only records real reminders', () => {
    const intake: Lead = { ...base, kind: 'intake', id: 4, name: '王小姐', clientName: '王小姐', token: 'tok4', step: 'intake_waiting', waitingFor: 'client', action: { kind: 'send_intake' } }
    const first = leadAction(intake)
    expect(first).toMatchObject({ label: '傳到 LINE', records: false })
    expect('message' in first && first.message).toContain('/s/tok4')
    const again = leadAction({ ...intake, action: { kind: 'remind_intake' } })
    expect(again).toMatchObject({ label: 'LINE 提醒填寫', records: true })
    expect('message' in again && again.message).toMatch(/^王小姐您好，之前傳給您的裝修需求調查/)
    const proposal = leadAction({
      ...base, step: 'proposal_sent', waitingFor: 'client', action: { kind: 'remind_client', targetId: 9 },
      reminder: { kind: 'proposal', title: '客廳風格 第 1 版', overdue: false, token: 'tok9', targetId: 9, waitingDays: 4 },
    })
    expect('message' in proposal && proposal.message).toMatch(/^林小姐您好，之前傳給您的設計提案「客廳風格 第 1 版」/)
  })
})

describe('lead texts', () => {
  it('lists expiry, the next appointment and the last reminder', () => {
    expect(leadDetails({ ...base, step: 'quote_sent', expired: true, budget: 1800000, budgetText: '150-180', lastRemindedAt: '2026-12-20T02:00:00Z', remindCount: 2,
      nextAppointment: { startsOn: '2026-12-25', startsAt: '10:00', title: '丈量' } })).toEqual([
      '報價已過期，業主不能簽', '12/25（五） 10:00 丈量', '上次提醒 12/20・共 2 次',
    ])
    expect(leadDetails(base)).toEqual([])
    expect(leadDetails({ ...base, budget: 1000000, estimate: { low: 745500, high: 997500 } })).toEqual(['概算 NT$\u00a0745,500～997,500'])
  })

  it('says how long nothing moved and hides an empty year', () => {
    expect(leadIdleText({ idleDays: 0 })).toBe('今天有動靜')
    expect(leadIdleText({ idleDays: 9 })).toBe('9 天沒動')
    expect(leadYearText({ came: 18, design: 7, construction: 5 })).toBe('近 12 個月來了 18 位新客，其中 7 位簽了設計委託單，5 位簽了工程報價。')
    expect(leadYearText({ came: 0, design: 0, construction: 0 })).toBe('')
  })

  it('leaves filled questionnaires to their own home task', () => {
    const board: Lead[] = [
      { ...base, id: 1, stale: true },
      { ...base, id: 2, kind: 'intake', step: 'intake_submitted', stale: true, action: { kind: 'create_case', targetId: 2 } },
      { ...base, id: 3 },
    ]
    expect(staleLeads(board).map(({ id }) => id)).toEqual([1])
    expect(answeredIntakeIds(board)).toEqual([2])
  })

  it('tells the next meeting after tomorrow, which today and tomorrow do not list', () => {
    const meeting = (startsOn: string, name: string): Lead => ({ ...base, name, nextAppointment: { startsOn, startsAt: '14:00', title: '第一次見面' } as Lead['nextAppointment'] })
    expect(nextLeadMeeting([meeting('2026-12-30', '王宅'), meeting('2026-12-28', '林宅'), meeting('2026-12-23', '張宅')], '2026-12-22')).toBe('12/28（一） 14:00 林宅')
    const shown = { startsOn: '2026-12-28', caseId: 7 } as Appointment
    expect(nextLeadMeeting([meeting('2026-12-28', '林宅')], '2026-12-22', shown)).toBe('')
    expect(nextLeadMeeting([meeting('2026-12-28', '林宅')], '2026-12-22', { ...shown, caseId: 8 })).toBe('12/28（一） 14:00 林宅')
    expect(nextLeadMeeting([meeting('2026-12-23', '張宅'), base], '2026-12-22')).toBe('')
  })
})
