import type { CrewAssignment, CrewFixState, CrewIssue, CrewIssueFix, CrewIssuePay, CrewIssueProgress, CrewIssueStatus, ShareCrewIssue } from '../api/types.ts'
import { toCrew } from './myWords.ts'
import { crewReworkMessage } from './crewDoneReview.ts'
import { holdsUpNextCrew } from './crewFixes.ts'
import { taipeiDay } from './dateText.ts'

export const maxCrewIssuePhotos = 5
export const maxCrewIssueText = 500
export const maxCrewIssueReply = 300
export const issuePhotoAlt = '師傅拍的現場問題'

export const siteIssueSituations = ['漏水', '尺寸不合', '材料不對', '位置跟圖不同', '現場不能施工']
export const takeOverSituations = ['沒做完', '裂開', '撞到', '漏水', '不平']
export const seePhotos = '看照片'

const situationSeparator = '：'

function withoutSituation(text: string, situations: string[]): string {
  const typed = text.trimStart()
  const picked = pickedSituation(typed, situations)
  return picked ? typed.slice(picked.length).replace(situationSeparator, '') : typed
}

export function pickedSituation(text: string, situations: string[]): string {
  const typed = text.trimStart()
  return situations.find((situation) => typed === situation || typed.startsWith(situation + situationSeparator)) ?? ''
}

export function applySituation(text: string, situation: string, situations: string[]): string {
  const details = withoutSituation(text, situations)
  if (pickedSituation(text, situations) === situation) {
    return details
  }
  return details ? `${situation}${situationSeparator}${details}` : situation
}

const labelRunes = 20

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
  fixing: { text: '已請前面的師傅回來改', badge: 'open' },
  fix_reported: { text: '說改好了，等設計師看過', badge: 'open' },
  fixed: { text: '改好了', badge: 'handled' },
}

export function crewIssueProgressLabel({ progress, fixTrade }: Pick<ShareCrewIssue, 'progress' | 'fixTrade'>): CrewIssueLabel {
  const { text, badge } = crewIssueProgressLabels[progress]
  switch (progress) {
    case 'fixing':
      return { text: `已請${fixTrade}師傅回來改`, badge }
    case 'fix_reported':
    case 'fixed':
      return { text: `${fixTrade}師傅${text}`, badge }
    default:
      return { text, badge }
  }
}

export function beingFixed({ progress }: Pick<ShareCrewIssue, 'progress'>): boolean {
  return progress === 'fixing' || progress === 'fix_reported'
}

export const crewIssueProgressHints: Partial<Record<CrewIssueProgress, string>> = {
  preparing: '還沒問業主，這一項先不要做。',
  client_pending: '變更單已經給業主，業主同意前先不要做這一項。',
  client_approved: '可以照變更後的內容做。',
  client_rejected: '怎麼做請先問設計師。',
  fixing: '改好前，這一處先不要蓋住或接著做。',
  fix_reported: '設計師看過後會再告訴您。',
  fixed: '可以繼續做了。',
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

type FollowUpState = Pick<CrewIssue, 'status' | 'changeOrderStatus' | 'changeOrderParked' | 'resultUntold' | 'fix'>

export function draftUnsent(issue: FollowUpState): boolean {
  return issue.status === 'handled' && issue.changeOrderStatus === 'draft' && !issue.changeOrderParked
}

export function waitsForFix({ fix }: Pick<CrewIssue, 'fix'>): boolean {
  return fix?.state === 'waiting'
}

export function fixOpen({ fix }: Pick<CrewIssue, 'fix'>): boolean {
  return fix !== undefined && fix.state !== 'done'
}

export function fixHoldsUp({ fix }: Pick<CrewIssue, 'fix'>, today: string): boolean {
  return fix !== undefined && holdsUpNextCrew({ state: fix.state, sentOn: fix.sentAt ? taipeiDay(fix.sentAt) : '', neededOn: fix.neededOn }, today)
}

export function needsFollowUp(issue: FollowUpState): boolean {
  return issue.status === 'open' || fixOpen(issue) || draftUnsent(issue) || Boolean(issue.resultUntold)
}

export function answerOrder(issue: FollowUpState & Pick<CrewIssue, 'waiting'>): number {
  if (issue.status === 'open') {
    return issue.waiting ? 0 : 1
  }
  if (fixOpen(issue)) {
    return waitsForFix(issue) ? 3 : 1
  }
  return draftUnsent(issue) ? 2 : 3
}

function fixBadge({ state, trade }: CrewIssueFix): CrewIssueLabel {
  const labels: Record<CrewFixState, CrewIssueLabel> = {
    unsent: { text: `還沒傳給${trade}`, badge: 'open' },
    waiting: { text: `等${trade}回來改`, badge: 'open' },
    reported: { text: '等你看改好沒', badge: 'open' },
    done: { text: `${trade}改好了`, badge: 'handled' },
  }
  return labels[state]
}

export function crewIssueBadge(issue: FollowUpState & Pick<CrewIssue, 'waiting'>): CrewIssueLabel {
  if (issue.fix && issue.status !== 'open') {
    return fixBadge(issue.fix)
  }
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
  const arranging = issues.filter((issue) => issue.progress === 'preparing' || issue.progress === 'client_pending' || beingFixed(issue)).length
  const answered = issues.length - waiting - arranging
  return [waiting > 0 && `${waiting} 件等回覆`, arranging > 0 && `${arranging} 件處理中`, answered > 0 && `${answered} 件有回覆`].filter(Boolean).join('・')
}

export function reworksAsOf(visits: Pick<CrewAssignment, 'id' | 'rework' | 'doneConfirmedAt'>[]): string {
  return visits.map(({ id, rework, doneConfirmedAt }) => (rework ? `|${id} ${rework.requestedAt} ${rework.doneAt ?? ''} ${doneConfirmedAt ?? ''}` : '')).join('')
}

export function changeOrderOutcome(issue: Pick<CrewIssue, 'changeOrderNumber' | 'changeOrderStatus'>): string {
  const outcomes: Record<string, string> = { draft: '草稿還沒傳給業主', sent: '等業主簽認', approved: '業主已同意', rejected: '業主已退回' }
  return `變更單 #${issue.changeOrderNumber}：${outcomes[issue.changeOrderStatus] ?? ''}`
}

export function issueLabel(description: string): string {
  const runes = Array.from(description.split(/\s+/).filter(Boolean).join(' '))
  return runes.length > labelRunes ? `${runes.slice(0, labelRunes).join('')}…` : runes.join('')
}

export function fixNote(trade: string, description: string): string {
  return `${trade.trim()}進場時看到：${description}`
}

type FixRequest = { crewName?: string; trade: string; note: string }

export function crewFixMessage({ crewName = '', trade, note }: FixRequest, caseName: string, hasPhotos: boolean, link: string): string {
  return crewReworkMessage({ crewName, caseName, trade }, note, link, hasPhotos)
}

function fixAnswer({ state, trade }: CrewIssueFix): string {
  switch (state) {
    case 'done':
      return `${trade}師傅改好了，可以繼續做。`
    case 'reported':
      return `${trade}師傅說改好了，我看過再跟您說。`
    default:
      return `我請${trade}師傅回來改，改好前這一處先不要蓋住或接著做。`
  }
}

function answer(issue: CrewIssue): string {
  if (issue.fix) {
    return [fixAnswer(issue.fix), issue.reply].filter(Boolean).join('\n')
  }
  if (issue.changeOrderStatus === 'approved') {
    return '業主同意變更了，可以照變更後的內容做。'
  }
  if (issue.changeOrderStatus === 'rejected') {
    return '業主沒同意變更，這一項先不要做，我再跟您說怎麼處理。'
  }
  if (issue.reply) {
    const asksClient = issue.asksExtra && !issue.changeOrderParked && (issue.changeOrderStatus === 'draft' || issue.changeOrderStatus === 'sent')
    return asksClient ? `${issue.reply}\n要加的錢我先問業主，確定了再跟您說。` : issue.reply
  }
  if (issue.changeOrderStatus === 'draft' && !issue.changeOrderParked) {
    return '我先準備變更單給業主看，業主同意前先不要做這一項。'
  }
  if (issue.changeOrderStatus === 'sent') {
    return '我先跟業主確認，業主同意前先不要做這一項。'
  }
  return issue.status === 'dismissed' ? '我看過了，不用另外處理。' : '我來安排處理，好了再跟您說。'
}

export function crewIssueMessage(issue: CrewIssue, newPay = ''): string {
  return toCrew(issue.crewName || issue.reporter, `您回報的「${issueLabel(issue.description)}」：${[answer(issue), newPay].filter(Boolean).join('\n')}\n連結裡也看得到：`)
}
