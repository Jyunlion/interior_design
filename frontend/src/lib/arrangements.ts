import type { CaseMoveInArrangement, MoveInArrangement, MoveInItem } from '../api/types.ts'
import { formatDay, monthDay } from './dateText.ts'

export const arrangementsSection = 'before-moving-in'

export function movingDay(items: MoveInItem[]): string {
  return items.find(({ key }) => key === 'moving')?.on ?? ''
}

export function arrangeBy({ by }: MoveInArrangement, today: string): string {
  return by <= today ? '建議現在就辦' : `建議最晚 ${formatDay(by)}`
}

export function arrangementsSummary(arrangements: MoveInArrangement[], today: string): string {
  const open = arrangements.filter(({ doneOn }) => !doneOn)
  if (open.length === 0) {
    return '都辦好了'
  }
  const now = open.filter(({ by }) => by <= today).length
  return now > 0 ? `還有 ${open.length} 件，${now} 件現在就辦` : `還有 ${open.length} 件，最早 ${monthDay(open[0].by)} 前`
}

export function movedSince({ doneFor }: MoveInArrangement, movingOn: string): string {
  return doneFor ? `您打勾時搬家是 ${monthDay(doneFor)}，現在是 ${monthDay(movingOn)}。約好的日子要不要跟著改？` : ''
}

export function trackedAsClientItems({ clientItems = [] }: MoveInArrangement): string {
  return clientItems.map((name) => `「${name}」`).join('')
}

const leftOutReasons = { scheduled: '工班排程有排，您會安排', unlisted: '上面那張清單不列', deposit: '押金分頁已經記了，由您去退' }

export function leftOutReason({ leftOut }: CaseMoveInArrangement): string {
  return leftOut ? leftOutReasons[leftOut] : ''
}
