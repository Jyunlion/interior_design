import type { CaseSummary, ClientRequest } from '../api/types.ts'
import { listNames } from './clientListNames.ts'

const sourceNames = { quote: '報價單', design_agreement: '設計委託單', construction_contract: '工程合約書', selections: '選材', ...listNames } as const

export function clientRequestSourceName(request: Pick<ClientRequest, 'sourceKind'>): string {
  return request.sourceKind ? sourceNames[request.sourceKind] : ''
}

export function clientRequestTitle(request: Pick<ClientRequest, 'location' | 'sourceKind'>): string {
  const source = clientRequestSourceName(request)
  const about = request.sourceKind === 'selections' && request.location ? `：${request.location}` : ''
  return source ? `${source}的問題${about}` : request.location
}

export type DocumentKind = keyof typeof sourceNames

export function questionTitle(request: Pick<ClientRequest, 'location' | 'sourceKind' | 'sourceId'>, versions: { id: number; version: number }[]): string {
  const asked = versions.find((document) => document.id === request.sourceId)
  return asked ? `第 ${asked.version} 版${clientRequestTitle(request)}` : clientRequestTitle(request)
}

export const questionTabs: Record<DocumentKind, string> = { quote: 'quotes', design_agreement: 'design-agreement', construction_contract: 'quotes', selections: 'selections', needs: 'changes', outlets: 'changes', lights: 'changes', cabinets: 'changes', doors: 'changes', aircons: 'changes' }

export function isListQuestion({ sourceKind }: Pick<ClientRequest, 'sourceKind'>): boolean {
  return sourceKind !== undefined && sourceKind in listNames
}

export function askedDocumentTab(title: string): string | undefined {
  const kinds = Object.keys(questionTabs) as DocumentKind[]
  const kind = kinds.find((candidate) => title.split('：')[0] === `${sourceNames[candidate]}的問題`)
  return kind && questionTabs[kind]
}

export function openRequestTab(summary: Pick<CaseSummary, 'openQuoteQuestions' | 'openAgreementQuestions' | 'openContractQuestions' | 'openSelectionQuestions'>): 'quotes' | 'design-agreement' | 'selections' | 'changes' {
  if (summary.openQuoteQuestions || summary.openContractQuestions) {
    return 'quotes'
  }
  if (summary.openAgreementQuestions) {
    return 'design-agreement'
  }
  return summary.openSelectionQuestions ? 'selections' : 'changes'
}
