import { describe, expect, it } from 'vitest'
import type { Lead, LeadActionKind } from '../api/types.ts'
import { leadAction, leadDetails, leadIdleText, leadYearText } from './leads.ts'

const base: Lead = {
  kind: 'case', id: 7, name: '林宅', clientName: '林小姐', step: 'measured', waitingFor: 'designer', idleDays: 3, stale: false, action: { kind: 'start_agreement' },
}

describe('lead actions', () => {
  it('links every designer step to the screen that does it', () => {
    const screens: [LeadActionKind, string][] = [
      ['measure', '/cases/7/measurements'],
      ['edit_estimate', '/cases/7/estimate'],
      ['open_estimate', '/cases/7/estimate'],
      ['start_agreement', '/cases/7?tab=design-agreement'],
      ['edit_agreement', '/design-agreements/5'],
      ['start_proposal', '/cases/7?tab=proposals'],
      ['open_proposal', '/proposals/5'],
      ['start_quote', '/cases/7?tab=quotes'],
      ['edit_quote', '/quotes/5?case=7'],
      ['answer_client', '/cases/7?tab=changes'],
    ]
    for (const [kind, to] of screens) {
      expect(leadAction({ ...base, action: { kind, targetId: 5 } })).toMatchObject({ to })
    }
    expect(leadAction({ ...base, step: 'quote_sent', expired: true, action: { kind: 'open_quote', targetId: 5 } })).toMatchObject({ label: '先延長報價期限' })
    expect(leadAction({ ...base, step: 'agreement_sent', expired: true, action: { kind: 'open_agreement', targetId: 5 } })).toEqual({ label: '先延長委託單期限', to: '/design-agreements/5' })
    expect(leadAction({ ...base, kind: 'intake', id: 4, action: { kind: 'create_case', targetId: 4 } })).toEqual({ label: '建立案件', to: '/cases/new?intake=4' })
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
  it('lists expiry, the next appointment, the budget and the last reminder', () => {
    expect(leadDetails({ ...base, step: 'quote_sent', expired: true, budget: 1800000, budgetText: '150-180', lastRemindedAt: '2026-12-20T02:00:00Z', remindCount: 2,
      nextAppointment: { startsOn: '2026-12-25', startsAt: '10:00', title: '丈量' } })).toEqual([
      '報價已過期，業主不能簽', '12/25（五） 10:00 丈量', '預算：150-180，最高 NT$ 1,800,000（180 萬）', '上次提醒 12/20・共 2 次',
    ])
    expect(leadDetails(base)).toEqual([])
    expect(leadDetails({ ...base, budget: 1000000, estimate: { low: 745500, high: 997500 } })).toEqual(['預算：約 NT$ 1,000,000（100 萬）', '概算 NT$\u00a0745,500～997,500'])
  })

  it('says how long nothing moved and hides an empty year', () => {
    expect(leadIdleText({ idleDays: 0 })).toBe('今天有動靜')
    expect(leadIdleText({ idleDays: 9 })).toBe('9 天沒動')
    expect(leadYearText({ came: 18, design: 7, construction: 5 })).toBe('近 12 個月來了 18 位新客，其中 7 位簽了設計委託單，5 位簽了工程報價。')
    expect(leadYearText({ came: 0, design: 0, construction: 0 })).toBe('')
  })
})
