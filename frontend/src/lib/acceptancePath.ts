import type { CaseHandover, PunchItem } from '../api/types.ts'
import { receivedCount } from './handover.ts'
import { awaitingConfirmation } from './punch.ts'

export type PathStep = 'fix' | 'accept' | 'handover'

export type PathStage = { step: PathStep; title: string; state: string; done: boolean }

type PathFacts = { items: PunchItem[]; acceptedAt: string | null; waitingForClient: boolean; handover: Pick<CaseHandover, 'items' | 'signedAt' | 'sharedAt'> | null }

function fixState(items: PunchItem[]): string {
  const reported = awaitingConfirmation(items).length
  const open = items.filter(({ status }) => status === 'open').length
  if (reported > 0) {
    return `${reported} 項待複驗`
  }
  return open > 0 ? `${open} 項待改善` : items.length > 0 ? '都改善了' : ''
}

function handoverState(handover: PathFacts['handover']): string {
  if (!handover || handover.items.length === 0) {
    return ''
  }
  if (handover.signedAt) {
    return '業主已簽收'
  }
  return handover.sharedAt ? `已勾 ${receivedCount(handover.items)}／${handover.items.length}` : `${handover.items.length} 項`
}

export function acceptancePath({ items, acceptedAt, waitingForClient, handover }: PathFacts): PathStage[] {
  const open = items.some(({ status }) => status === 'open')
  const accepted = Boolean(acceptedAt)
  return [
    { step: 'fix', title: '缺失改善', state: fixState(items), done: accepted || (!open && (items.length > 0 || waitingForClient)) },
    { step: 'accept', title: '業主驗收', state: accepted ? '業主已簽' : waitingForClient ? '等業主簽' : '', done: accepted },
    { step: 'handover', title: '交屋點交', state: handoverState(handover), done: Boolean(handover?.signedAt) },
  ]
}

export function stepNow(path: PathStage[]): PathStep | undefined {
  return path.find(({ done }) => !done)?.step
}

export const stepPanelId = (step: PathStep) => `acceptance-${step}`
