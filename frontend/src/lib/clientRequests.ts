import type { ChangeOrder, ClientRequest } from '../api/types.ts'
import { replyByText } from './clientMessages.ts'
import { todayInTaipei, changeAmountText } from './format.ts'
import { toClient } from './myWords.ts'
import { clientRequestSourceName } from './clientRequestNames.ts'

const labelRunes = 20

export type ClientRequestOutcome = 'drafting' | 'awaiting' | 'approved' | 'rejected'

export function clientRequestLabel(request: Pick<ClientRequest, 'location' | 'description'>): string {
  if (request.location) {
    return request.location
  }
  const text = request.description.split(/\s+/).filter(Boolean).join(' ')
  const runes = Array.from(text)
  return runes.length > labelRunes ? `${runes.slice(0, labelRunes).join('')}…` : text
}

export function declineReplyMessage(clientName: string, request: Pick<ClientRequest, 'location' | 'description' | 'reply' | 'sourceKind' | 'sourceToken'>): string {
  const source = clientRequestSourceName(request)
  if (source) {
    const place = request.sourceToken ? `${source}連結` : '進度連結'
    return toClient(clientName, `您問${source}的「${clientRequestLabel(request)}」：${request.reply}\n${place}裡也看得到：`)
  }
  return toClient(clientName, `您提的「${clientRequestLabel(request)}」：${request.reply}\n進度連結裡也看得到：`)
}

export function convertedRequestMessage(
  clientName: string,
  request: Pick<ClientRequest, 'location' | 'description'>,
  order: Pick<ChangeOrder, 'number' | 'total' | 'replyBy'>,
  today = todayInTaipei(),
): string {
  const deadline = replyByText(order.replyBy, today)
  return toClient(clientName, `您提的「${clientRequestLabel(request)}」已整理成變更單 #${order.number}，${changeAmountText(order.total)}，請${deadline}看連結簽認：`, 'changeOrder')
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
