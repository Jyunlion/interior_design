import type { CrewAssignment, CrewRework } from '../api/types.ts'
import { toCrew } from './myWords.ts'

export type CrewReviewState = 'none' | 'pending' | 'rework' | 'confirmed'

type Reviewable = { doneAt: string | null; doneConfirmedAt?: string | null; rework?: CrewRework | null }

export const maxReworkNote = 300
export const maxReworkPhotos = 3

export function crewReviewState(crew: Reviewable): CrewReviewState {
  if (crew.doneAt && crew.doneConfirmedAt) {
    return 'confirmed'
  }
  if (crew.rework && !crew.rework.doneAt) {
    return 'rework'
  }
  return crew.doneAt ? 'pending' : 'none'
}

export function pastReworkRequest(crew: Reviewable): CrewRework | null {
  const state = crewReviewState(crew)
  return (state === 'pending' || state === 'confirmed') && crew.rework ? crew.rework : null
}

export function openPunchConfirmText(openPunchItems: number | undefined): string {
  return openPunchItems && openPunchItems > 0 ? `仍有 ${openPunchItems} 項缺失未改善，仍要確認完工？` : ''
}

type Recipient = Pick<CrewAssignment, 'crewName' | 'caseName' | 'trade'>

export function crewDoneConfirmedMessage(crew: Recipient, link: string, pay = ''): string {
  const claiming = pay ? `工錢 ${pay}，在連結裡就能請款：\n` : ''
  return toCrew(crew.crewName, `「${crew.caseName}」${crew.trade}我看過了，確認完工，辛苦了！\n${claiming}${link}`)
}

export function crewReworkMessage(crew: Recipient, note: string, link: string, hasPhotos = true): string {
  return toCrew(crew.crewName, `「${crew.caseName}」${crew.trade}還有地方要麻煩補做：\n${note}\n${hasPhotos ? '照片在連結裡，' : ''}補好後請在連結按「補做完成回報」：${link}`)
}
