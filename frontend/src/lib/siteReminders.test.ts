import { describe, expect, it } from 'vitest'
import type { Case, CaseCrewAssignment, DelayRisk } from '../api/types.ts'
import { overlapsAhead, silentCrews, siteReminders, siteReminderText } from './siteReminders.ts'

const today = '2026-12-22'
const visit = (id: number, trade: string, startsOn: string, endsOn: string, more: Partial<CaseCrewAssignment> = {}) =>
  ({ id, trade, crewName: `${trade}師傅`, crewPhone: '', startsOn, endsOn, doneAt: null, confirmedAt: '2026-12-01T00:00:00Z', ...more }) as CaseCrewAssignment
const caseOf = (more: Partial<Case> = {}) => ({ id: 7, summary: {}, ...more }) as Case

describe('siteReminders', () => {
  it('stays silent when nothing waits', () => {
    expect(siteReminders({ caseData: caseOf(), visits: [visit(1, '水電', today, today)], notices: [], unlisted: [], today })).toEqual([])
  })

  it('puts a crew that has not reported before trades without a date and names outside the directory', () => {
    const risks: DelayRisk[] = [{ kind: 'unreported', assignmentId: 1 }, { kind: 'afterFinish', assignmentId: 2 }]
    const caseData = caseOf({ summary: { delayRisks: risks, addedAfterDone: [{ trade: '木作', changeOrders: [2] }] }, stage: { phase: 'unscheduled', current: [], next: [] }, unscheduledTrades: ['木作', '泥作'] } as unknown as Partial<Case>)
    const visits = [visit(2, '水電', '2026-12-24', '2026-12-28', { confirmedAt: null, insurance: { contactId: 3, expiresOn: '2026-12-25', note: '', phone: '' } })]
    const reminders = siteReminders({ caseData, visits, notices: [], unlisted: [{ name: '阿忠', trades: [], phone: '' } as never], today })
    expect(reminders.map(siteReminderText)).toEqual(['1 組該完工還沒回報，完工日可能延誤', '1 個追加的工種還沒排', '1 組師傅還沒回覆', '1 個工種還沒排', '1 位意外險會過期', '1 位還沒在通訊錄'])
  })

  it('does not say a crew that asked for another day has not answered', () => {
    const reschedule = { requestedAt: '2026-12-21T00:00:00Z', by: '阿水', startsOn: '2026-12-30', endsOn: '2026-12-30', reason: '下雨' }
    expect(silentCrews([visit(1, '水電', '2026-12-24', '2026-12-25', { confirmedAt: null, reschedule })], today)).toEqual([])
  })

  it('asks only about crews on site or coming within a week', () => {
    const waiting = { confirmedAt: null }
    const visits = [
      visit(1, '水電', '2026-12-21', '2026-12-23', waiting),
      visit(2, '泥作', '2026-12-29', '2026-12-30', waiting),
      visit(3, '木作', '2026-12-30', '2026-12-31', waiting),
      visit(4, '油漆', '2026-12-14', '2026-12-15', waiting),
    ]
    expect(silentCrews(visits, today).map(({ visit: { id }, reason }) => [id, reason])).toEqual([[2, '還沒確認進場']])
  })

  it('names the trades sharing the site from today on', () => {
    const visits = [visit(1, '水電', '2026-12-18', '2026-12-23'), visit(2, '泥作', '2026-12-18', '2026-12-24'), visit(3, '木作', '2026-12-25', '2026-12-26')]
    expect(overlapsAhead(visits, undefined, today).map(({ text }) => text)).toEqual(['水電和泥作 12/22～12/23'])
  })
})
