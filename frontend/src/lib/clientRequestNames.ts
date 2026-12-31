import type { CaseSummary, ClientRequest } from '../api/types.ts'
import { listNames } from './clientListNames.ts'

const sourceNames = { quote: '報價單', design_agreement: '設計委託單', construction_contract: '工程合約書', selections: '選材', drawing_approval: '圖面', meeting: '會議紀錄', settlement: '結算單', ...listNames } as const

export function clientRequestSourceName(request: Pick<ClientRequest, 'sourceKind'>): string {
  return request.sourceKind ? sourceNames[request.sourceKind] : ''
}

const namesItsSubject: ReadonlySet<ClientRequest['sourceKind']> = new Set(['selections', 'drawing_approval', 'meeting'] as const)

export function clientRequestTitle(request: Pick<ClientRequest, 'location' | 'sourceKind'>): string {
  const source = clientRequestSourceName(request)
  const about = namesItsSubject.has(request.sourceKind) && request.location ? `：${request.location}` : ''
  return source ? `${source}的問題${about}` : request.location
}

export type DocumentKind = keyof typeof sourceNames

export function questionTitle(request: Pick<ClientRequest, 'location' | 'sourceKind' | 'sourceId'>, versions: { id: number; version: number }[]): string {
  const asked = versions.find((document) => document.id === request.sourceId)
  return asked ? `第 ${asked.version} 版${clientRequestTitle(request)}` : clientRequestTitle(request)
}

const questionPlaces: Record<DocumentKind, string> = { quote: '?tab=quotes', design_agreement: '?tab=design-agreement', construction_contract: '?tab=quotes', selections: '?tab=selections', drawing_approval: '?tab=documents', meeting: '?tab=meetings', settlement: '/settlement', needs: '?tab=changes', outlets: '?tab=changes', lights: '?tab=changes', cabinets: '?tab=changes', doors: '?tab=changes', aircons: '?tab=changes' }

export function questionPath(caseId: number, kind?: DocumentKind): string {
  return `/cases/${caseId}${kind ? questionPlaces[kind] : '?tab=changes'}`
}

export function isListQuestion({ sourceKind }: Pick<ClientRequest, 'sourceKind'>): boolean {
  return sourceKind !== undefined && sourceKind in listNames
}

export function askedDocument(title: string): DocumentKind | undefined {
  const kinds = Object.keys(questionPlaces) as DocumentKind[]
  return kinds.find((candidate) => title.split('：')[0] === `${sourceNames[candidate]}的問題`)
}

type OpenQuestions = Pick<CaseSummary, 'openQuoteQuestions' | 'openAgreementQuestions' | 'openContractQuestions' | 'openSelectionQuestions' | 'openDrawingQuestions' | 'openMeetingQuestions' | 'openSettlementQuestions'>

export function openQuestion(summary: OpenQuestions): DocumentKind | undefined {
  const waiting: [DocumentKind, number | undefined][] = [
    ['quote', summary.openQuoteQuestions || summary.openContractQuestions],
    ['design_agreement', summary.openAgreementQuestions],
    ['settlement', summary.openSettlementQuestions],
    ['drawing_approval', summary.openDrawingQuestions],
    ['meeting', summary.openMeetingQuestions],
    ['selections', summary.openSelectionQuestions],
  ]
  return waiting.find(([, count]) => count)?.[0]
}
