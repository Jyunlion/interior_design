import type { CaseCrewAssignment, CrewReadiness } from '../api/types.ts'
import { crewReviewState } from './crewDoneReview.ts'
import { assignmentInsuranceWarning } from './crewInsurance.ts'
import { claimBlockedByPay, payAckState, payTermsOf } from './crewPay.ts'
import { crewPayExpense } from './crewPayExpense.ts'
import { formatDay } from './dateText.ts'

export type CrewNote = 'overdue' | 'notAsked' | 'notConfirmed' | 'unseen' | 'insurance' | 'confirmed' | 'confirmedByPhone' | 'payNotAgreed' | 'done' | 'payOpen' | 'payUnset'

export type SharedNotes = ReadonlySet<CrewNote>

export const noSharedNotes: SharedNotes = new Set()

const alwaysOpenCrews = 3

const noteTexts: Partial<Record<CrewNote, { some: string; all?: string }>> = {
  overdue: { some: '過了預定完工日還沒回報' },
  notAsked: { some: '還沒請師傅確認進場' },
  notConfirmed: { some: '還沒確認進場' },
  unseen: { some: '改過的內容師傅還沒看過', all: '組改過的內容師傅都還沒看過' },
  insurance: { some: '意外險會過期', all: '組的意外險都會過期' },
  confirmed: { some: '確認進場了' },
  confirmedByPhone: { some: '電話確認進場了' },
  payNotAgreed: { some: '還沒在連結同意工錢' },
  payOpen: { some: '工錢還沒記完' },
  payUnset: { some: '還沒講好工錢' },
}

export type NotedVisit = { assignment: CaseCrewAssignment; waits?: CrewReadiness; unseen: string }

export function cardsStayOpen(crews: CaseCrewAssignment[]): boolean {
  return crews.length <= alwaysOpenCrews
}

export function crewNotes({ assignment: crew, waits, unseen }: NotedVisit, today: string, everyCardOpen: boolean): CrewNote[] {
  const terms = payTermsOf(crew)
  const payNotAgreed = everyCardOpen && terms !== null && !crew.workOrders?.length && payAckState(terms, crew.payAck).kind === 'none'
  if (crew.doneAt) {
    const confirmed = crewReviewState(crew) === 'confirmed'
    return [...(confirmed ? (['done'] as const) : []), ...(confirmed && crewPayExpense(crew) !== null ? (['payOpen'] as const) : []), ...(confirmed && claimBlockedByPay(crew) ? (['payUnset'] as const) : []), ...(payNotAgreed ? (['payNotAgreed'] as const) : [])]
  }
  if (!everyCardOpen) {
    return []
  }
  const asked = waits?.gaps.find((gap) => gap.kind === 'crew')
  const listed: [CrewNote, boolean][] = [
    ['overdue', crew.endsOn < today],
    ['notAsked', asked !== undefined && !asked.sent],
    ['notConfirmed', Boolean(asked?.sent)],
    ['unseen', unseen !== ''],
    ['insurance', assignmentInsuranceWarning(crew, today)?.level === 'danger'],
    ['confirmed', Boolean(crew.confirmedAt && !crew.confirmedByPhone) && crew.endsOn >= today],
    ['confirmedByPhone', Boolean(crew.confirmedAt && crew.confirmedByPhone) && crew.endsOn >= today],
    ['payNotAgreed', payNotAgreed],
  ]
  return listed.filter(([, holds]) => holds).map(([note]) => note)
}

export function sharedNotesOf(visits: NotedVisit[], today: string, everyCardOpen: boolean): { shared: SharedNotes; lines: string[] } {
  const noted = visits.map((visit) => ({ crew: visit.assignment, notes: crewNotes(visit, today, everyCardOpen) }))
  const having = (note: CrewNote) => noted.filter(({ notes }) => notes.includes(note)).map(({ crew }) => crew)
  const shared = new Set([...new Set(noted.flatMap(({ notes }) => notes))].filter((note) => having(note).length > 1))
  const trades = visits.map(({ assignment }) => assignment.trade)
  const nameOf = ({ trade, startsOn }: CaseCrewAssignment) => (trades.filter((other) => other === trade).length > 1 ? `${trade} ${formatDay(startsOn)}` : trade)
  const lines = [...shared].flatMap((note) => {
    const text = noteTexts[note]
    const crews = having(note)
    if (!text) {
      return []
    }
    if (crews.length < visits.length) {
      return [`${crews.map(nameOf).join('、')}：${text.some}`]
    }
    return [`${crews.length} ${text.all ?? `組都${text.some}`}`]
  })
  return { shared, lines }
}

export function withoutSharedAsk(readiness: CrewReadiness | undefined, shared: SharedNotes): CrewReadiness | undefined {
  const asked = readiness?.gaps.find((gap) => gap.kind === 'crew')
  if (!readiness || !asked || !shared.has(asked.sent ? 'notConfirmed' : 'notAsked')) {
    return readiness
  }
  const gaps = readiness.gaps.filter((gap) => gap !== asked)
  return gaps.length > 0 ? { ...readiness, gaps } : undefined
}
