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
  client_pending: { text: '跟業主確認中', badge: 'open' },
  client_approved: { text: '業主同意變更', badge: 'handled' },
  client_rejected: { text: '業主沒同意變更', badge: 'overdue' },
}

export const crewIssueProgressHints: Partial<Record<CrewIssueProgress, string>> = {
  client_pending: '業主同意前先不要做這一項。',
  client_approved: '可以照變更後的內容做。',
  client_rejected: '怎麼做請先問設計師。',
}

export const crewIssuePayTexts: Record<CrewIssuePay, { text: string; settled: boolean }> = {
  open: { text: '這段工錢還沒談好，先跟設計師確認', settled: false },
  agreed: { text: '工錢已談好，以上面的議定工錢為準', settled: true },
  by_day: { text: '工錢照點工算，做幾天記幾天', settled: true },
}

export const crewIssueStatusLabels: Record<CrewIssueStatus, string> = {
  open: '待處理',
  handled: '已處理',
  dismissed: '不處理',
  withdrawn: '師傅已撤回',
}

export function crewIssueBadge(issue: Pick<CrewIssue, 'status' | 'waiting'>): CrewIssueLabel {
  if (issue.status === 'open') {
    return issue.waiting ? { text: '停下來等你', badge: 'overdue' } : { text: crewIssueStatusLabels.open, badge: 'open' }
  }
  return { text: crewIssueStatusLabels[issue.status], badge: issue.status === 'handled' ? 'handled' : 'draft' }
}

export function crewIssuesMeta(issues: Pick<ShareCrewIssue, 'progress'>[]): string {
  const waiting = issues.filter((issue) => issue.progress === 'waiting').length
  if (waiting > 0) {
    return `${waiting} 件等回覆`
  }
  return issues.length > 0 ? `${issues.length} 件` : ''
}

export function changeOrderOutcome(issue: Pick<CrewIssue, 'changeOrderNumber' | 'changeOrderStatus'>): string {
  const outcomes: Record<string, string> = { draft: '草稿還沒送出', sent: '等業主簽認', approved: '業主已同意', rejected: '業主已退回' }
  return `變更單 #${issue.changeOrderNumber}：${outcomes[issue.changeOrderStatus] ?? ''}`
}

function issueLabel(description: string): string {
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
  if (issue.changeOrderId) {
    return '我先跟業主確認，業主同意前先不要做這一項。'
  }
  return issue.status === 'dismissed' ? '我看過了，不用另外處理。' : '我來安排處理，好了再跟您說。'
}

export function crewIssueMessage(issue: CrewIssue): string {
  return `${crewGreeting(issue.crewName || issue.reporter, '師傅您好')}，您回報的「${issueLabel(issue.description)}」：${answer(issue)}\n連結裡也看得到：`
}
