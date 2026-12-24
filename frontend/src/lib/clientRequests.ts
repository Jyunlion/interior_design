import type { CaseSummary, ChangeOrder, ClientRequest } from '../api/types.ts'
import { changeAmountText, replyByText } from './clientMessages.ts'
import { todayInTaipei } from './format.ts'

const labelRunes = 20

export type ClientRequestOutcome = 'drafting' | 'awaiting' | 'approved' | 'rejected'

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

export function clientRequestLabel(request: Pick<ClientRequest, 'location' | 'description'>): string {
  if (request.location) {
    return request.location
  }
  const text = request.description.split(/\s+/).filter(Boolean).join(' ')
  const runes = Array.from(text)
  return runes.length > labelRunes ? `${runes.slice(0, labelRunes).join('')}…` : text
}

function greeting(clientName: string): string {
  return clientName ? `${clientName}您好` : '您好'
}

export function declineReplyMessage(clientName: string, request: Pick<ClientRequest, 'location' | 'description' | 'reply' | 'sourceKind' | 'sourceToken'>): string {
  const source = clientRequestSourceName(request)
  if (source) {
    const place = request.sourceToken ? `${source}連結` : '進度連結'
    return `${greeting(clientName)}，您問${source}的「${clientRequestLabel(request)}」：${request.reply}\n${place}裡也看得到：`
  }
  return `${greeting(clientName)}，您提的「${clientRequestLabel(request)}」：${request.reply}\n進度連結裡也看得到：`
}

export function convertedRequestMessage(
  clientName: string,
  request: Pick<ClientRequest, 'location' | 'description'>,
  order: Pick<ChangeOrder, 'number' | 'total' | 'replyBy'>,
  today = todayInTaipei(),
): string {
  const deadline = replyByText(order.replyBy, today)
  return `${greeting(clientName)}，您提的「${clientRequestLabel(request)}」已整理成變更單 #${order.number}，${changeAmountText(order.total)}，請${deadline}看連結簽認：`
}

export function clientRequestOutcome(order: Pick<ChangeOrder, 'status'> | undefined): ClientRequestOutcome {
  switch (order?.status) {
    case 'sent':
      return 'awaiting'
    case 'approved':
      return 'approved'
    case 'rejected':
      return 'rejected'
    default:
      return 'drafting'
  }
}

export function originRequest(requests: ClientRequest[], orderId: number): ClientRequest | undefined {
  return requests.find((request) => request.status === 'converted' && request.changeOrderId === orderId)
}
