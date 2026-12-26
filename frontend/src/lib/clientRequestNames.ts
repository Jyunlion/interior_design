import type { CaseSummary, ClientRequest } from '../api/types.ts'

const sourceNames = { quote: '報價單', design_agreement: '設計委託單', construction_contract: '工程合約書' } as const

export function clientRequestSourceName(request: Pick<ClientRequest, 'sourceKind'>): string {
  return request.sourceKind ? sourceNames[request.sourceKind] : ''
}

export function clientRequestTitle(request: Pick<ClientRequest, 'location' | 'sourceKind'>): string {
  const source = clientRequestSourceName(request)
  return source ? `${source}的問題` : request.location
}

export type DocumentKind = keyof typeof sourceNames

export function questionTitle(request: Pick<ClientRequest, 'location' | 'sourceKind' | 'sourceId'>, versions: { id: number; version: number }[]): string {
  const asked = versions.find((document) => document.id === request.sourceId)
  return asked ? `第 ${asked.version} 版${clientRequestTitle(request)}` : clientRequestTitle(request)
}

export const questionTabs: Record<DocumentKind, string> = { quote: 'quotes', design_agreement: 'design-agreement', construction_contract: 'quotes' }

export function askedDocumentTab(title: string): string | undefined {
  const kinds = Object.keys(questionTabs) as DocumentKind[]
  const kind = kinds.find((candidate) => clientRequestTitle({ location: '', sourceKind: candidate }) === title)
  return kind && questionTabs[kind]
}

export function openRequestTab(summary: Pick<CaseSummary, 'openQuoteQuestions' | 'openAgreementQuestions' | 'openContractQuestions'>): 'quotes' | 'design-agreement' | 'changes' {
  if (summary.openQuoteQuestions || summary.openContractQuestions) {
    return 'quotes'
  }
  return summary.openAgreementQuestions ? 'design-agreement' : 'changes'
}
