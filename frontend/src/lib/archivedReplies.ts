import type { ArchivedReply } from '../api/types.ts'
import { caseLabel } from './caseLabel.ts'
import { installmentPath } from './casePlaces.ts'
import { questionTabs, type DocumentKind } from './clientRequestNames.ts'
import type { TodayTask } from './todayTasks.ts'

function whatCameIn({ transfers = 0, repairs = 0, defects = 0, requests = 0 }: ArchivedReply): string {
  const parts: [number, string][] = [
    [transfers, `回報匯款 ${transfers} 筆`],
    [requests, `提問 ${requests} 件`],
    [defects, `圈了要修的 ${defects} 處`],
    [repairs, `報修 ${repairs} 項`],
  ]
  return parts.flatMap(([count, text]) => (count > 0 ? [text] : [])).join('、')
}

function placeOf({ caseId, transfers, milestoneId, requests, requestKind }: ArchivedReply): string {
  if (transfers && milestoneId) {
    return installmentPath(caseId, milestoneId)
  }
  return `/cases/${caseId}?tab=${requests ? (questionTabs[requestKind as DocumentKind] ?? 'changes') : 'punch'}`
}

export function replyCount({ transfers = 0, repairs = 0, defects = 0, requests = 0 }: ArchivedReply): number {
  return transfers + repairs + defects + requests
}

export function archivedRepliesTask(replies: ArchivedReply[]): TodayTask {
  if (replies.length === 1) {
    const [only] = replies
    return { key: 'archivedReplies', label: `業主${whatCameIn(only)}`, detail: caseLabel({ caseName: only.caseName, caseArchived: true }), to: placeOf(only) }
  }
  return { key: 'archivedReplies', label: '封存的案件有業主的新動作', detail: replies.map(({ caseName }) => caseName).join('、') }
}
