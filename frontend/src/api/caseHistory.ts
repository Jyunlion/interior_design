import type { Studio } from './types.ts'
import type { SignatureKind } from './fileUrls.ts'
import { request } from './request.ts'

export type CaseEventKind =
  | 'confirmed'
  | 'in_person'
  | 'refused'
  | 'asked'
  | 'taken_back'
  | 'cancelled'
  | 'client_did'
  | 'sent'
  | 'opened'
  | 'link_closed'
  | 'billed'
  | 'bill_withdrawn'
  | 'transfer'
  | 'paid'
  | 'paid_deleted'
  | 'refunded'
  | 'date_changed'
  | 'date_confirmed'
  | 'date_asked'
  | 'date_told'
  | 'crew_done'
  | 'phone_agreed'
  | 'taken_over'

export type CaseEvent = {
  key: string
  kind: CaseEventKind
  at: string
  who: string
  crewName?: string
  what: string
  subject: string
  detail?: string
  privateNote?: string
  unknown?: string
  later?: string
  amount?: number
  lastAt?: string
  times?: number
  lines?: { text: string; amount?: number }[]
  document?: { kind: string; id: number }
  signature?: { kind?: SignatureKind; id?: number; image?: string }
}

export type CaseHistory = { caseName: string; clientName: string; address: string; studio: Studio; events: CaseEvent[] }

export const caseHistoryApi = {
  get: (caseId: number) => request<CaseHistory>('GET', `/cases/${caseId}/history`),
}
