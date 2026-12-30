import { describe, expect, it } from 'vitest'
import type { ClientIntake, Lead } from '../api/types.ts'
import { emptyLifestyle } from './intakeLifestyle.ts'
import { findProspect, profileGroups, prospectGroups, prospectHistory, prospectStage, prospectWish, stepsDone } from './prospects.ts'

const intake: ClientIntake = {
  id: 4, token: 't', label: '王小姐', note: '朋友介紹', status: 'submitted', contactName: '王美麗', phone: '0912345678', address: '台北市大安區復興南路 1 號', areaPing: 32.5, budget: 1800000, budgetText: '150-180',
  houseType: 'resale', spaces: '三房兩廳', finishBy: '2027-06', lifestyle: { ...emptyLifestyle, adults: 2, stylesLiked: ['nordic'] }, photoIds: [], referencePhotoIds: [],
  createdAt: '2026-12-01T00:00:00Z', submittedAt: '2026-12-02T00:00:00Z', updatedAt: '2026-12-02T00:00:00Z', disabledAt: null, caseId: null, convertedAt: null, lastOpenedAt: null, openCount: 0, lastRemindedAt: null, remindCount: 0,
}

const lead: Lead = { kind: 'intake', id: 4, name: '王美麗', step: 'intake_submitted', waitingFor: 'designer', idleDays: 1, stale: false, budget: 1800000, budgetText: '150-180', action: { kind: 'create_case', targetId: 4 } }
const caseLead: Lead = { ...lead, kind: 'case', id: 9, name: '林宅', step: 'measured', waitingFor: 'client', areaPing: 28, address: '新北市板橋區文化路 1 號', budget: 1234000, budgetText: undefined, action: { kind: 'open_case' } }
const today = '2026-12-08'

describe('prospects', () => {
  it('puts what they want on one line in their own words, and falls back to the note', () => {
    expect(prospectWish({ lead, intake })).toBe('32.5 坪・大安區・中古屋・預算 150-180 萬・北歐')
    expect(prospectWish({ lead: { ...lead, budget: 0, budgetText: '還沒想好' }, intake })).toContain('預算 還沒想好')
    expect(prospectWish({ lead, intake: { ...intake, areaPing: 0, areaText: '30-40 坪' } })).toMatch(/^30-40 坪・/)
    expect(prospectWish({ lead: caseLead })).toMatch(/^28 坪・板橋區・預算 NT\$\s1,234,000$/)
    const unanswered = { ...intake, address: '', areaPing: 0, budget: 0, budgetText: '', houseType: '' as const, lifestyle: emptyLifestyle }
    expect(prospectWish({ lead: { ...lead, budget: 0, budgetText: '' }, intake: unanswered })).toBe('朋友介紹')
  })

  it('names the stage and the wait from the first answer to the case', () => {
    const stage = (extra: Partial<Lead>, about: ClientIntake = intake) => prospectStage({ lead: { ...lead, ...extra }, intake: about }, today)
    const waiting = { ...intake, status: 'waiting' as const, submittedAt: null }
    expect(stage({ step: 'intake_waiting', idleDays: 3 }, waiting)).toEqual({ text: '調查還沒填', wait: '3 天沒動', late: false })
    expect(stage({ step: 'intake_waiting' }, { ...waiting, lastOpenedAt: '2026-12-07T00:00:00Z' }).text).toBe('看過調查，還沒填')
    expect(stage({})).toEqual({ text: '換你約見面', wait: '等你 6 天', late: false })
    expect(stage({}, { ...intake, submittedAt: '2026-12-01T00:00:00Z' }).late).toBe(true)
    expect(stage({}, { ...intake, submittedAt: '2026-12-08T00:00:00Z' }).wait).toBe('今天填的')
    const meets = (startsOn: string, startsAt = '14:00') => stage({ nextAppointment: { startsOn, startsAt, title: '見面' } })
    expect(meets('2026-12-28')).toEqual({ text: '約好 12/28 14:00', wait: '還有 20 天', late: false })
    expect(meets('2026-12-09', '')).toMatchObject({ text: '約好 12/9', wait: '明天' })
    expect(meets('2026-12-08').wait).toBe('今天')
    expect(stage({ metOn: '2026-12-06' })).toEqual({ text: '見過了', wait: '見面後 2 天', late: false })
    expect(stage({ step: 'case_created', idleDays: 9, stale: true })).toEqual({ text: '已建案', wait: '9 天沒動', late: true })
    expect([stepsDone({ ...lead, step: 'intake_waiting' }), stepsDone(lead), stepsDone({ ...lead, metOn: today }), stepsDone(caseLead)]).toEqual([0, 1, 3, 4])
  })

  it('keeps those waiting for the designer first and finds everybody by their old links', () => {
    const built = { ...intake, id: 5, status: 'converted' as const, caseId: 9 }
    const signed = { ...intake, id: 6, status: 'converted' as const, caseId: 77 }
    const groups = prospectGroups({ leads: [caseLead, lead], paused: [{ kind: 'intake', id: 7, name: '', reason: '', pausedAt: '2026-12-01T00:00:00Z' }] }, [intake, built, signed, { ...intake, id: 7 }])
    expect(groups.yours.map(({ key }) => key)).toEqual(['4'])
    expect(groups.theirs.map(({ key }) => key)).toEqual(['case-9'])
    expect(groups.closed.map(({ key }) => key)).toEqual(['6'])
    expect(findProspect(groups, '5')?.key).toBe('case-9')
    expect(findProspect(groups, 'case-9')?.name).toBe('林宅')
    expect(findProspect(groups, '7')?.name).toBe('未命名的新客')
    expect(findProspect(groups, '99')).toBeUndefined()
    expect(findProspect(groups, null)).toBeUndefined()
  })

  it('groups the answers and tells the history newest first', () => {
    expect(profileGroups({ lead, intake }).map(({ title, facts }) => [title, facts.map(({ title: name }) => name)])).toEqual([
      ['房子', ['地址', '坪數', '屋況']], ['預算與時間', ['預算', '希望完工']], ['空間與生活', ['空間需求', '同住成員']], ['風格', ['喜歡的風格']],
    ])
    const { agreed, happened } = prospectHistory({ lead, intake: { ...intake, meetingOn: '2026-12-10', meetingAt: '14:00', lastRemindedAt: '2026-12-01T10:00:00Z', remindCount: 1 } }, today)
    expect(agreed).toEqual([{ at: '2026-12-10T14:00:00+08:00', text: '見面' }])
    expect(happened.map(({ text }) => text)).toEqual(['填好需求調查', '用 LINE 提醒，共 1 次', '產生需求調查連結'])
  })
})
