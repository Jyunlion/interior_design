import { describe, expect, it } from 'vitest'
import {
  activeNoticeCases,
  clientStopNoticeMessage,
  crewStopNoticeMessage,
  newStopNoticeDraft,
  noticeStatus,
  parseStopNotice,
  stopNoticeForwardText,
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
})
