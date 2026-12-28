import { describe, expect, it } from 'vitest'
import type { CrewIssue } from '../api/types.ts'
import { changeOrderOutcome, crewIssueBadge, crewIssueMessage, crewIssuesMeta } from './crewIssues.ts'
import { otherOpenCrewIssues } from './summaryCounts.ts'

const issue: CrewIssue = {
  id: 4,
  caseId: 7,
  crewAssignmentId: 9,
  trade: '水電',
  crewName: '阿明',
  reporter: '阿明',
  description: '浴室牆內漏水，\n水管位置跟圖不同，要不要先打開牆面看',
  waiting: true,
  status: 'open',
  reply: '',
  todoId: null,
  todoDone: false,
  changeOrderId: null,
  changeOrderNumber: 0,
  changeOrderStatus: '',
  createdAt: '2026-12-13T02:00:00Z',
  handledAt: null,
  lineSentAt: null,
  photoIds: [],
}

describe('crewIssueMessage', () => {
  it('quotes a short one-line label and the designer reply', () => {
    expect(crewIssueMessage({ ...issue, status: 'handled', reply: '先打開看' })).toBe(
      '阿明師傅您好，您回報的「浴室牆內漏水， 水管位置跟圖不同，要不要…」：先打開看\n連結裡也看得到：',
    )
  })

  it.each([
    [{ status: 'handled', changeOrderId: 3, changeOrderStatus: 'draft' }, '我先準備變更單給業主看，業主同意前先不要做這一項'],
    [{ status: 'handled', changeOrderId: 3, changeOrderStatus: 'sent' }, '我先跟業主確認，業主同意前先不要做這一項'],
    [{ status: 'handled', changeOrderId: 3, changeOrderStatus: 'approved', reply: '等業主' }, '業主同意變更了'],
    [{ status: 'handled', changeOrderId: 3, changeOrderStatus: 'rejected' }, '業主沒同意變更'],
    [{ status: 'handled', todoId: 5 }, '我來安排處理'],
    [{ status: 'dismissed' }, '不用另外處理'],
  ] as [Partial<CrewIssue>, string][])('answers %o with %s', (change, expected) => {
    expect(crewIssueMessage({ ...issue, ...change })).toContain(expected)
  })
})

describe('crew issue labels', () => {
  it('flags a waiting report as urgent only while it is open', () => {
    expect(crewIssueBadge(issue)).toEqual({ text: '停下來等你', badge: 'overdue' })
    expect(crewIssueBadge({ ...issue, status: 'handled', changeOrderStatus: 'draft' })).toEqual({ text: '草稿還沒傳', badge: 'open' })
    expect(crewIssueBadge({ ...issue, waiting: false }).text).toBe('待處理')
    expect(crewIssueBadge({ ...issue, status: 'withdrawn' }).text).toBe('師傅已撤回')
  })

  it('summarises the crew fold', () => {
    expect(crewIssuesMeta([])).toBe('')
    expect(crewIssuesMeta([{ progress: 'waiting' }, { progress: 'replied' }])).toBe('1 件等回覆・1 件有回覆')
    expect(crewIssuesMeta([{ progress: 'client_pending' }, { progress: 'client_approved' }])).toBe('1 件處理中・1 件有回覆')
  })

  it('tells where the change order stands', () => {
    expect(changeOrderOutcome({ changeOrderNumber: 2, changeOrderStatus: 'sent' })).toBe('變更單 #2：等業主簽認')
  })

  it('counts waiting reports apart from the others', () => {
    expect(otherOpenCrewIssues({ openCrewIssues: 3, waitingCrewIssues: 1 })).toBe(2)
    expect(otherOpenCrewIssues({})).toBe(0)
  })
})
