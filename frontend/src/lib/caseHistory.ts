import { signatureUrl } from '../api/client.ts'
import type { CaseEvent, CaseEventKind } from '../api/caseHistory.ts'
import { meetingAnchor } from './agendaPath.ts'
import { installmentPath } from './billingTrigger.ts'
import { clientItemsAnchor } from './clientItems.ts'
import { fullDate, taipeiDay } from './dateText.ts'
import { formatDateTime, formatMoney } from './format.ts'
import { handoverAnchor } from './handover.ts'
import { quotePath } from './quoteLinks.ts'
import { scheduleAnchor } from './schedule.ts'
import { selectionPath } from './selections.ts'

export type HistoryFilter = 'confirm' | 'all' | 'client' | 'sent' | 'money' | 'dates' | 'phone'

export const historyFilters: { key: HistoryFilter; label: string }[] = [
  { key: 'confirm', label: '業主確認' },
  { key: 'all', label: '全部' },
  { key: 'client', label: '退回與提出' },
  { key: 'sent', label: '傳出與打開' },
  { key: 'money', label: '錢' },
  { key: 'dates', label: '日期' },
  { key: 'phone', label: '電話講好' },
]

const filterOf: Record<CaseEventKind, HistoryFilter> = {
  confirmed: 'confirm',
  in_person: 'confirm',
  refused: 'client',
  asked: 'client',
  taken_back: 'client',
  cancelled: 'client',
  client_did: 'client',
  sent: 'sent',
  opened: 'sent',
  link_closed: 'sent',
  billed: 'money',
  bill_withdrawn: 'money',
  transfer: 'money',
  paid: 'money',
  paid_deleted: 'money',
  refunded: 'money',
  date_changed: 'dates',
  date_confirmed: 'dates',
  date_asked: 'dates',
  date_told: 'dates',
  crew_done: 'dates',
  phone_agreed: 'phone',
}

export const historyLimits = [
  '「打開」只留下第一次、最近一次和次數，不知道是誰打開的；10 分鐘內重開算同一次，清單改過再傳會重新算。',
  '選材、清單與進度連結只留下最近一次傳出的時間。',
  '師傅的進場日期改過後，舊的確認時間不留；刪掉的排程與草稿查不到。',
  '在 LINE、電話或當面說的，沒有記進系統的都不在這裡。',
]

export function chosenFilter(asked: string | null, events: CaseEvent[]): HistoryFilter {
  return historyFilters.find(({ key }) => key === asked)?.key ?? (events.some((event) => filterOf[event.kind] === 'confirm') ? 'confirm' : 'all')
}

const plain = (text: string) => text.normalize('NFKC').toLowerCase()

export function historyTerms(query: string): string[] {
  return query.trim().split(/\s+/).filter(Boolean)
}

function wordsOf(event: CaseEvent): string {
  const { who, crewName, what, detail, privateNote, unknown, later, amount, lines = [] } = event
  const day = taipeiDay(event.at)
  return plain([fullDate(day), day, who, crewName, what, detail, privateNote, unknown, later, amount !== undefined && `${formatMoney(amount)} ${amount}`, ...lines.map(({ text }) => text)].filter(Boolean).join('\n'))
}

export function searchedEvents(events: CaseEvent[], query: string): CaseEvent[] {
  const terms = historyTerms(query).map(plain)
  return terms.length === 0 ? events : events.filter((event) => {
    const words = wordsOf(event)
    return terms.every((term) => words.includes(term))
  })
}

export function inFilter(events: CaseEvent[], filter: HistoryFilter): CaseEvent[] {
  return filter === 'all' ? events : events.filter((event) => filterOf[event.kind] === filter)
}

export function linesFirst(event: CaseEvent, query: string): { found: NonNullable<CaseEvent['lines']>; rest: NonNullable<CaseEvent['lines']> } {
  const terms = historyTerms(query).map(plain)
  const lines = event.lines ?? []
  const holds = ({ text }: { text: string }) => terms.some((term) => plain(text).includes(term))
  return { found: lines.filter(holds), rest: lines.filter((line) => !holds(line)) }
}

export type HistoryDay = { day: string; events: CaseEvent[] }

export function byDay(events: CaseEvent[]): HistoryDay[] {
  const days: HistoryDay[] = []
  for (const event of events) {
    const day = taipeiDay(event.at)
    if (days.at(-1)?.day !== day) {
      days.push({ day, events: [] })
    }
    days[days.length - 1].events.push(event)
  }
  return days
}

export function followUpText({ kind, times = 0, lastAt, at }: CaseEvent): string {
  if (kind === 'opened') {
    return times > 1 && lastAt && lastAt !== at ? `共打開 ${times} 次，最近 ${formatDateTime(lastAt)}` : ''
  }
  return lastAt ? `最近一次傳到 LINE 或複製：${formatDateTime(lastAt)}` : ''
}

export function signatureSource({ signature }: CaseEvent): string {
  return signature?.image ?? (signature?.kind && signature.id ? signatureUrl(signature.kind, signature.id) : '')
}

export function proofLabel(event: CaseEvent): string {
  if (event.kind === 'in_person') {
    return '設計師記的'
  }
  return event.signature ? '有簽名' : '按確認，沒有手寫簽名'
}

export function hasProof({ kind }: CaseEvent): boolean {
  return kind === 'confirmed' || kind === 'in_person' || kind === 'refused'
}

export function documentPath({ document }: CaseEvent, caseId: number): string {
  if (!document) {
    return ''
  }
  const { kind, id } = document
  const inCase = (rest: string) => `/cases/${caseId}${rest}`
  switch (kind) {
    case 'quote':
      return quotePath(id, caseId)
    case 'change_order':
      return `/change-orders/${id}`
    case 'design_agreement':
      return `/design-agreements/${id}`
    case 'construction_contract':
      return `/construction-contracts/${id}`
    case 'proposal':
      return `/proposals/${id}`
    case 'meeting':
      return inCase(`?tab=meetings#${meetingAnchor(id)}`)
    case 'drawing':
      return inCase(`/drawings/${id}`)
    case 'estimate':
    case 'settlement':
    case 'needs':
    case 'outlets':
    case 'cabinets':
    case 'lights':
    case 'weekly':
      return inCase(`/${kind}`)
    case 'selections':
      return id ? selectionPath(caseId, id) : inCase('?tab=selections')
    case 'client_item':
      return inCase(`?tab=selections#${clientItemsAnchor}`)
    case 'payment':
      return installmentPath(caseId, id)
    case 'crew':
      return inCase(`?tab=schedule#${scheduleAnchor(id)}`)
    case 'appointment':
      return inCase('?tab=schedule')
    case 'client_request':
      return inCase('?tab=changes')
    case 'handover':
      return inCase(`?tab=punch#${handoverAnchor}`)
    case 'acceptance':
    case 'punch':
      return inCase('?tab=punch')
    default:
      return inCase('')
  }
}
