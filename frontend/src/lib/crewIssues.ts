import type { CaseSummary, CrewIssue, CrewIssuePay, CrewIssueProgress, CrewIssueStatus, ShareCrewIssue } from '../api/types.ts'
import { crewGreeting } from './greeting.ts'

export const crewIssuesAnchor = 'crew-issues'
export const maxCrewIssuePhotos = 5
export const maxCrewIssueText = 500
export const maxCrewIssueReply = 300

const labelRunes = 20

export function crewIssuesPath(caseId: number): string {
  return `/cases/${caseId}?tab=schedule#${crewIssuesAnchor}`
}

export function waitingCrewIssues(summary: Pick<CaseSummary, 'waitingCrewIssues'>): number {
  return summary.waitingCrewIssues ?? 0
}

export function otherOpenCrewIssues(summary: Pick<CaseSummary, 'openCrewIssues' | 'waitingCrewIssues'>): number {
  return (summary.openCrewIssues ?? 0) - (summary.waitingCrewIssues ?? 0)
}

export type CrewIssueLabel = { text: string; badge: string }

export const crewIssueProgressLabels: Record<CrewIssueProgress, CrewIssueLabel> = {
  waiting: { text: '等設計師回覆', badge: 'open' },
  replied: { text: '設計師已回覆', badge: 'handled' },
  arranging: { text: '設計師安排處理', badge: 'handled' },
  dismissed: { text: '不用處理', badge: 'handled' },
  preparing: { text: '設計師準備變更單', badge: 'open' },
  client_pending: { text: '等業主決定', badge: 'open' },
  client_approved: { text: '業主同意變更', badge: 'handled' },
  client_rejected: { text: '業主沒同意變更', badge: 'overdue' },
}

export const crewIssueProgressHints: Partial<Record<CrewIssueProgress, string>> = {
  preparing: '還沒問業主，這一項先不要做。',
  client_pending: '變更單已經給業主，業主同意前先不要做這一項。',
  client_approved: '可以照變更後的內容做。',
  client_rejected: '怎麼做請先問設計師。',
}

export const crewIssuePayTexts: Record<CrewIssuePay, { text: string; settled: boolean }> = {
  open: { text: '這段工錢還沒談好，先跟設計師確認', settled: false },
  agreed: { text: '工錢已談好，以議定工錢為準', settled: true },
  by_day: { text: '工錢照點工算，做幾天記幾天', settled: true },
}

export const crewIssueStatusLabels: Record<CrewIssueStatus, string> = {
  open: '待處理',
  handled: '已處理',
  dismissed: '不處理',
  withdrawn: '師傅已撤回',
}

type FollowUpState = Pick<CrewIssue, 'status' | 'changeOrderStatus' | 'changeOrderParked' | 'resultUntold'>

export function draftUnsent(issue: FollowUpState): boolean {
  return issue.status === 'handled' && issue.changeOrderStatus === 'draft' && !issue.changeOrderParked
}

export function needsFollowUp(issue: FollowUpState): boolean {
  return issue.status === 'open' || draftUnsent(issue) || Boolean(issue.resultUntold)
}

export function answerOrder(issue: FollowUpState & Pick<CrewIssue, 'waiting'>): number {
  if (issue.status === 'open') {
    return issue.waiting ? 0 : 1
  }
  return draftUnsent(issue) ? 2 : 3
}

export function crewIssueBadge(issue: FollowUpState & Pick<CrewIssue, 'waiting'>): CrewIssueLabel {
  if (draftUnsent(issue)) {
    return { text: '草稿還沒傳', badge: 'open' }
  }
  if (issue.resultUntold) {
    return { text: '還沒告訴師傅', badge: 'open' }
  }
  if (issue.status === 'open') {
    return issue.waiting ? { text: '停下來等你', badge: 'overdue' } : { text: crewIssueStatusLabels.open, badge: 'open' }
  }
  return { text: crewIssueStatusLabels[issue.status], badge: issue.status === 'handled' ? 'handled' : 'draft' }
}

export function crewIssuesMeta(issues: Pick<ShareCrewIssue, 'progress'>[]): string {
  const waiting = issues.filter((issue) => issue.progress === 'waiting').length
  const arranging = issues.filter((issue) => issue.progress === 'preparing' || issue.progress === 'client_pending').length
  const answered = issues.length - waiting - arranging
  return [waiting > 0 && `${waiting} 件等回覆`, arranging > 0 && `${arranging} 件處理中`, answered > 0 && `${answered} 件有回覆`].filter(Boolean).join('・')
}

export function changeOrderOutcome(issue: Pick<CrewIssue, 'changeOrderNumber' | 'changeOrderStatus'>): string {
  const outcomes: Record<string, string> = { draft: '草稿還沒傳給業主', sent: '等業主簽認', approved: '業主已同意', rejected: '業主已退回' }
  return `變更單 #${issue.changeOrderNumber}：${outcomes[issue.changeOrderStatus] ?? ''}`
}

export function issueLabel(description: string): string {
  const runes = Array.from(description.split(/\s+/).filter(Boolean).join(' '))
  return runes.length > labelRunes ? `${runes.slice(0, labelRunes).join('')}…` : runes.join('')
}

function answer(issue: CrewIssue): string {
  if (issue.changeOrderStatus === 'approved') {
    return '業主同意變更了，可以照變更後的內容做。'
  }
  if (issue.changeOrderStatus === 'rejected') {
    return '業主沒同意變更，這一項先不要做，我再跟您說怎麼處理。'
  }
  if (issue.reply) {
    return issue.reply
  }
  if (issue.changeOrderStatus === 'draft' && !issue.changeOrderParked) {
    return '我先準備變更單給業主看，業主同意前先不要做這一項。'
  }
  if (issue.changeOrderStatus === 'sent') {
    return '我先跟業主確認，業主同意前先不要做這一項。'
  }
  return issue.status === 'dismissed' ? '我看過了，不用另外處理。' : '我來安排處理，好了再跟您說。'
}

export function crewIssueMessage(issue: CrewIssue): string {
  return `${crewGreeting(issue.crewName || issue.reporter, '師傅您好')}，您回報的「${issueLabel(issue.description)}」：${answer(issue)}\n連結裡也看得到：`
}
