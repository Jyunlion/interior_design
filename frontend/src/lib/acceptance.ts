import type { AcceptanceHold, VisitLeft, WorkLeft } from '../api/types.ts'
import { installmentPath } from './billingTrigger.ts'
import { formatNearDate } from './format.ts'

export type LeftLine = { what: string; state: string }

const shownVisits = 5

function visitLine({ trade, crewName, startsOn, reported, coming }: VisitLeft): LeftLine {
  const what = [trade, crewName].filter(Boolean).join(' ')
  if (reported) {
    return { what, state: '說做完了，等你確認' }
  }
  return { what, state: coming ? `${formatNearDate(startsOn)} 才進場` : '還沒回報做完' }
}

export function workLeftLines({ startsOn, quoteUnsigned, visits = [], trades = [] }: WorkLeft): LeftLine[] {
  const hidden = visits.length - shownVisits
  return [
    ...(startsOn ? [{ what: '預計開工', state: formatNearDate(startsOn) }] : []),
    ...(quoteUnsigned ? [{ what: '報價單', state: '業主還沒簽' }] : []),
    ...visits.slice(0, shownVisits).map(visitLine),
    ...(hidden > 0 ? [{ what: `另外 ${hidden} 組師傅`, state: '也還沒做完' }] : []),
    ...(trades.length > 0 ? [{ what: trades.join('、'), state: '還沒排師傅' }] : []),
  ]
}

export function workLeftTitle({ notStarted }: WorkLeft): string {
  return notStarted ? '還沒開工，業主現在不能簽驗收' : '還沒全部做完，業主現在不能簽驗收'
}

export type HoldLine = { text: string; link?: string; path?: string; undoable: boolean }

export function holdLine(caseId: number, { kind, name = '', milestoneId = 0 }: AcceptanceHold): HoldLine {
  switch (kind) {
    case 'payment_requested':
      return { text: `「${name}」已經請款，先撤回請款`, link: '去撤回', path: installmentPath(caseId, milestoneId), undoable: true }
    case 'payment_received':
      return { text: `「${name}」已經收款；記錯了才刪掉收款，再撤回請款`, link: '看收款', path: installmentPath(caseId, milestoneId), undoable: true }
    case 'handover_signed':
      return { text: '業主已經簽收點交清單', undoable: false }
    case 'settlement_signed':
      return { text: '業主已經簽了完工結算單', undoable: false }
  }
}
