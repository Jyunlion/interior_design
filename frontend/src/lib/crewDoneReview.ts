import type { CrewAssignment, CrewRework } from '../api/types.ts'
import { crewGreeting } from './greeting.ts'

export type CrewReviewState = 'none' | 'pending' | 'rework' | 'confirmed'

type Reviewable = { doneAt: string | null; doneConfirmedAt?: string | null; rework?: CrewRework | null }

export const maxReworkNote = 300
export const maxReworkPhotos = 3

export function crewReviewState(crew: Reviewable): CrewReviewState {
  if (!crew.doneAt) {
    return 'none'
  }
  if (crew.doneConfirmedAt) {
    return 'confirmed'
  }
  return crew.rework && !crew.rework.doneAt ? 'rework' : 'pending'
}

export function pastReworkRequest(crew: Reviewable): CrewRework | null {
  const state = crewReviewState(crew)
  return (state === 'pending' || state === 'confirmed') && crew.rework ? crew.rework : null
}

export function openPunchConfirmText(openPunchItems: number | undefined): string {
  return openPunchItems && openPunchItems > 0 ? `仍有 ${openPunchItems} 項缺失未改善，仍要確認完工？` : ''
}

type Recipient = Pick<CrewAssignment, 'crewName' | 'caseName' | 'trade'>

export function crewDoneConfirmedMessage(crew: Recipient, link: string): string {
  const greeting = crewGreeting(crew.crewName, '師傅您好')
  return `${greeting}，「${crew.caseName}」${crew.trade}我看過了，確認完工，辛苦了！\n${link}`
}

export function crewReworkMessage(crew: Recipient, note: string, link: string): string {
  const greeting = crewGreeting(crew.crewName, '師傅您好')
  return `${greeting}，「${crew.caseName}」${crew.trade}還有地方要麻煩補做：\n${note}\n照片在連結裡，補好後請在連結按「補做完成回報」：${link}`
}
