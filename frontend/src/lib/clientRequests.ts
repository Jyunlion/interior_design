import type { ChangeOrder, ClientRequest } from '../api/types.ts'
import { changeAmountText } from './clientMessages.ts'
import { formatDay } from './schedule.ts'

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

function greeting(clientName: string): string {
  return clientName ? `${clientName}您好` : '您好'
}

export function declineReplyMessage(clientName: string, request: Pick<ClientRequest, 'location' | 'description' | 'reply'>): string {
  return `${greeting(clientName)}，您提的「${clientRequestLabel(request)}」：${request.reply}\n進度連結裡也看得到：`
}

export function convertedRequestMessage(
  clientName: string,
  request: Pick<ClientRequest, 'location' | 'description'>,
  order: Pick<ChangeOrder, 'number' | 'total' | 'replyBy'>,
): string {
  const deadline = order.replyBy ? `於 ${formatDay(order.replyBy)}前` : ''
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
