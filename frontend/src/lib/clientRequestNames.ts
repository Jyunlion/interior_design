import type { CaseSummary, ClientRequest } from '../api/types.ts'
import { listNames } from './clientListNames.ts'

const sourceNames = { quote: '報價單', design_agreement: '設計委託單', construction_contract: '工程合約書', selections: '選材', drawing_approval: '圖面', meeting: '會議紀錄', ...listNames } as const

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

export const questionTabs: Record<DocumentKind, string> = { quote: 'quotes', design_agreement: 'design-agreement', construction_contract: 'quotes', selections: 'selections', drawing_approval: 'documents', meeting: 'meetings', needs: 'changes', outlets: 'changes', lights: 'changes', cabinets: 'changes', doors: 'changes', aircons: 'changes' }

export function isListQuestion({ sourceKind }: Pick<ClientRequest, 'sourceKind'>): boolean {
  return sourceKind !== undefined && sourceKind in listNames
}

export function askedDocumentTab(title: string): string | undefined {
  const kinds = Object.keys(questionTabs) as DocumentKind[]
  const kind = kinds.find((candidate) => title.split('：')[0] === `${sourceNames[candidate]}的問題`)
  return kind && questionTabs[kind]
}

type OpenQuestions = Pick<CaseSummary, 'openQuoteQuestions' | 'openAgreementQuestions' | 'openContractQuestions' | 'openSelectionQuestions' | 'openDrawingQuestions' | 'openMeetingQuestions'>

export function openRequestTab(summary: OpenQuestions): 'quotes' | 'design-agreement' | 'documents' | 'meetings' | 'selections' | 'changes' {
  if (summary.openQuoteQuestions || summary.openContractQuestions) {
    return 'quotes'
  }
  if (summary.openAgreementQuestions) {
    return 'design-agreement'
  }
  if (summary.openDrawingQuestions) {
    return 'documents'
  }
  if (summary.openMeetingQuestions) {
    return 'meetings'
  }
  return summary.openSelectionQuestions ? 'selections' : 'changes'
}
