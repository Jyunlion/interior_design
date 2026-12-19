import { describe, expect, it } from 'vitest'
import {
  activeNoticeCases,
  clientStopNoticeMessage,
  crewStopNoticeMessage,
  newStopNoticeDraft,
  noticeStatus,
  parseStopNotice,
  preBreakBillingLine,
  preBreakBillingTotal,
  preBreakReadyText,
  stopNoticeForwardText,
  upcomingBillingNotices,
} from './stopNotices.ts'

const notice = { title: '春節停工公告', startsOn: '2027-02-05', endsOn: '2027-02-14', message: '有急事請 LINE 我' }

describe('stop notices', () => {
  it('offers only cases that are neither archived nor accepted', () => {
    const cases = [
      { id: 1, archivedAt: null, acceptedAt: null },
      { id: 2, archivedAt: '2026-12-01T00:00:00Z', acceptedAt: null },
      { id: 3, archivedAt: null, acceptedAt: '2026-12-01T00:00:00Z' },
    ]
    expect(activeNoticeCases(cases).map((c) => c.id)).toEqual([1])
  })

  it('validates the draft and points at the field to fix', () => {
    const draft = { ...newStopNoticeDraft([1]), startsOn: '2027-02-05', endsOn: '2027-02-14' }
    expect(parseStopNotice(draft)).toEqual({ input: { ...draft, title: '春節停工公告' } })
    expect(parseStopNotice({ ...draft, startsOn: '' })).toMatchObject({ field: 'startsOn' })
    expect(parseStopNotice({ ...draft, endsOn: '2027-02-01' })).toMatchObject({ field: 'endsOn', error: '結束日不能早於開始日' })
    expect(parseStopNotice({ ...draft, endsOn: '2027-04-30' })).toMatchObject({ field: 'endsOn' })
    expect(parseStopNotice({ ...draft, caseIds: [] })).toMatchObject({ field: 'caseIds' })
  })

  it('tells whether links show the notice', () => {
    expect(noticeStatus(notice, '2027-01-20')).toEqual({ text: '16 天後開始', badge: 'sent', onLinks: false })
    expect(noticeStatus(notice, '2027-01-22').onLinks).toBe(true)
    expect(noticeStatus(notice, '2027-02-14')).toMatchObject({ text: '停工中', onLinks: true })
    expect(noticeStatus(notice, '2027-02-15')).toMatchObject({ text: '已結束', onLinks: false })
  })

  it('writes client and crew LINE text ending where the link goes', () => {
    expect(clientStopNoticeMessage(notice, { name: '林宅', clientName: '林小姐' })).toBe(
      '林小姐您好，「林宅」春節停工公告：2/5（五）～2/14（日）停工。\n有急事請 LINE 我\n施工進度隨時看這裡：',
    )
    expect(crewStopNoticeMessage({ ...notice, message: '' }, '林宅', { crewName: '阿明' })).toBe(
      '阿明師傅您好，「林宅」春節停工公告：2/5（五）～2/14（日）停工，這段期間請不要進場。\n進場資訊看這裡：',
    )
  })

  it('forwards the notice without any link', () => {
    expect(stopNoticeForwardText(notice, '林宅')).toBe('春節停工公告：「林宅」2/5（五）～2/14（日）停工。\n有急事請 LINE 我')
    expect(stopNoticeForwardText({ ...notice, caseNames: ['林宅', '陳宅'] }, '')).toContain('「林宅、陳宅」')
  })

  it('adds the pre-break billing line only when installments are given', () => {
    const billing = [
      { ordinal: 2, amount: 300000 },
      { ordinal: 3, amount: 120000 },
    ]
    expect(preBreakBillingLine([])).toBe('')
    expect(preBreakBillingTotal(billing)).toBe(420000)
    expect(clientStopNoticeMessage({ ...notice, message: '' }, { name: '林宅', clientName: '' }, billing)).toBe(
      '您好，「林宅」春節停工公告：2/5（五）～2/14（日）停工。\n停工前請款：第 2 期 NT$ 300,000、第 3 期 NT$ 120,000\n施工進度隨時看這裡：',
    )
  })

  it('says when each pre-break installment becomes billable', () => {
    expect(preBreakReadyText({ readyNow: true, readyOn: '2026-12-01', triggerKind: 'quote_confirmed' })).toBe('現在就可以請款')
    expect(preBreakReadyText({ readyNow: false, readyOn: '2027-01-10', triggerKind: 'trade_start', trade: '木作' })).toBe('預計 1/10「木作」進場後可請')
    expect(preBreakReadyText({ readyNow: false, readyOn: '2027-01-20', triggerKind: 'trade_done', trade: '油漆' })).toBe('預計 1/20「油漆」完工後可請')
  })
})

describe('upcomingBillingNotices', () => {
  it('keeps notices starting after today and within 30 days, soonest first', () => {
    const notices = [
      { id: 1, startsOn: '2027-01-20' },
      { id: 2, startsOn: '2026-12-19' },
      { id: 3, startsOn: '2027-01-18' },
      { id: 4, startsOn: '2027-01-19' },
      { id: 5, startsOn: '2026-12-20' },
    ]
    expect(upcomingBillingNotices(notices, '2026-12-19').map((n) => n.id)).toEqual([5, 3])
  })
})
