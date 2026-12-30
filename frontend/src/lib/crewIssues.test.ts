import { describe, expect, it } from 'vitest'
import type { CrewIssue, CrewIssueFix } from '../api/types.ts'
import { answerOrder, changeOrderOutcome, crewFixMessage, crewIssueBadge, crewIssueMessage, crewIssueProgressLabel, crewIssuesMeta, fixHoldsUp, fixNote, needsFollowUp, waitsForFix } from './crewIssues.ts'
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

const fix: CrewIssueFix = { assignmentId: 12, trade: '水電', crewName: '老陳', state: 'waiting', note: '木作進場時看到：出線盒歪了', askedAt: '2026-12-13T02:00:00Z', sentAt: '2026-12-13T02:05:00Z', reportedAt: null, doneAt: null }

describe('請前面的師傅回來改', () => {
  const asked = (extra: Partial<CrewIssueFix> = {}): CrewIssue => ({ ...issue, trade: '木作', status: 'handled', fix: { ...fix, ...extra } })

  it('傳給前面師傅的訊息帶著回報內容和連結，有照片才提照片', () => {
    expect(crewFixMessage({ ...fix, note: fixNote('木作', '出線盒歪了') }, '林宅', true, 'https://x/s/t')).toBe(
      '老陳師傅您好，「林宅」水電還有地方要麻煩補做：\n木作進場時看到：出線盒歪了\n照片在連結裡，補好後請在連結按「補做完成回報」：https://x/s/t',
    )
    expect(crewFixMessage(fix, '林宅', false, 'https://x/s/t')).not.toContain('照片')
  })

  it.each([
    [{ state: 'unsent' }, '還沒傳給水電', true, false],
    [{}, '等水電回來改', true, true],
    [{ state: 'reported' }, '等你看改好沒', true, false],
    [{ state: 'done' }, '水電改好了', false, false],
  ] as [Partial<CrewIssueFix>, string, boolean, boolean][])('%o 標成「%s」', (extra, text, followUp, waits) => {
    expect(crewIssueBadge(asked(extra)).text).toBe(text)
    expect(needsFollowUp(asked(extra))).toBe(followUp)
    expect(waitsForFix(asked(extra))).toBe(waits)
  })

  it('在等師傅的排在要自己動手的後面', () => {
    const issues = [asked(), asked({ state: 'reported' }), issue]
    expect([...issues].sort((a, b) => answerOrder(a) - answerOrder(b)).map((each) => each.fix?.state)).toEqual([undefined, 'reported', 'waiting'])
  })

  it('傳過隔天還沒改好，回報的師傅又在場才提醒', () => {
    expect(fixHoldsUp(asked({ neededOn: '2026-12-13' }), '2026-12-13')).toBe(false)
    expect(fixHoldsUp(asked({ neededOn: '2026-12-13' }), '2026-12-14')).toBe(true)
    expect(fixHoldsUp(asked({ neededOn: '2026-12-20' }), '2026-12-14')).toBe(false)
  })

  it.each([
    [{}, '我請水電師傅回來改，改好前這一處先不要蓋住或接著做。'],
    [{ state: 'reported' }, '水電師傅說改好了，我看過再跟您說。'],
    [{ state: 'done' }, '水電師傅改好了，可以繼續做。'],
  ] as [Partial<CrewIssueFix>, string][])('告訴回報的師傅 %o，不寫前面師傅的名字', (extra, answer) => {
    const message = crewIssueMessage(asked(extra))
    expect(message).toContain(answer)
    expect(message).not.toContain('老陳')
  })

  it('回報的師傅在自己的連結看到進度', () => {
    expect(crewIssueProgressLabel({ progress: 'fixing', fixTrade: '水電' }).text).toBe('已請水電師傅回來改')
    expect(crewIssueProgressLabel({ progress: 'fix_reported', fixTrade: '水電' }).text).toBe('水電師傅說改好了，等設計師看過')
    expect(crewIssueProgressLabel({ progress: 'fixed', fixTrade: '水電' }).text).toBe('水電師傅改好了')
    expect(crewIssuesMeta([{ progress: 'fixing' }, { progress: 'fixed' }])).toBe('1 件處理中・1 件有回覆')
  })
})

describe('crewIssueMessage', () => {
  it('quotes a short one-line label and the designer reply', () => {
    expect(crewIssueMessage({ ...issue, status: 'handled', reply: '先打開看' })).toBe(
      '阿明師傅您好，您回報的「浴室牆內漏水， 水管位置跟圖不同，要不要…」：先打開看\n連結裡也看得到：',
    )
  })

  it.each([
    [{ status: 'handled', changeOrderId: 3, changeOrderStatus: 'draft' }, '我先準備變更單給業主看，業主同意前先不要做這一項'],
    [{ status: 'handled', changeOrderId: 3, changeOrderStatus: 'sent' }, '我先跟業主確認，業主同意前先不要做這一項'],
    [{ status: 'handled', changeOrderId: 3, changeOrderStatus: 'draft', reply: '可以換', asksExtra: true }, '可以換\n要加的錢我先問業主，確定了再跟您說。'],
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
