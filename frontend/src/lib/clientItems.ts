import type { ClientItem, ClientItemStatus } from '../api/types.ts'
import { clientGreeting, type MessageCase } from './clientMessages.ts'
import { addDays, formatDay } from './schedule.ts'
import { daysBetween } from './todos.ts'

export const clientItemDueSoonDays = 3
export const clientItemsAnchor = 'client-items'
export const suggestedLeadDays = 2

export const clientItemStatusLabels: Record<ClientItemStatus, string> = {
  pending: '未買',
  bought: '已買',
  delivered: '已送到工地',
}

type DatedItem = Pick<ClientItem, 'status' | 'neededBy'>
type LineItem = Pick<ClientItem, 'name' | 'quantity' | 'specNote' | 'neededBy'> & { status?: ClientItemStatus }
type NamedItem = DatedItem & Pick<ClientItem, 'name'>

export function clientItemDueSoon(item: DatedItem, today: string): boolean {
  return item.status !== 'delivered' && item.neededBy !== '' && item.neededBy <= addDays(today, clientItemDueSoonDays)
}

export function clientItemOverdue(item: DatedItem, today: string): boolean {
  return item.status !== 'delivered' && item.neededBy !== '' && item.neededBy < today
}

export function clientItemOverdueDays(item: DatedItem, today: string): number {
  return clientItemOverdue(item, today) ? daysBetween(item.neededBy, today) : 0
}

export function clientItemDeadlineText(item: DatedItem, today: string): string {
  if (!item.neededBy) {
    return ''
  }
  const overdueDays = clientItemOverdueDays(item, today)
  return `${formatDay(item.neededBy)}前送到${overdueDays > 0 ? `・已逾期 ${overdueDays} 天` : ''}`
}

export function clientItemsDueSummary(items: NamedItem[], today: string): string[] {
  const overdue = items.filter((item) => clientItemOverdue(item, today))
  const soon = items.filter((item) => clientItemDueSoon(item, today) && !clientItemOverdue(item, today))
  const lines: string[] = []
  if (overdue.length > 0) {
    lines.push(`${overdue.map((item) => `${item.name}已逾期 ${clientItemOverdueDays(item, today)} 天`).join('、')}，還沒送到工地。`)
  }
  if (soon.length > 0) {
    lines.push(`${soon.length} 項自備品 ${clientItemDueSoonDays} 天內要送到工地，還沒送到。`)
  }
  return lines
}

export function suggestedNeededBy(startsOn: string): string {
  return addDays(startsOn, -suggestedLeadDays)
}

export function quantityText(quantity: number): string {
  return quantity > 1 ? ` ×${quantity}` : ''
}

function lineItemOverdue(item: LineItem, today?: string): boolean {
  return today !== undefined && clientItemOverdue({ status: item.status ?? 'pending', neededBy: item.neededBy }, today)
}

export function clientItemLine(item: LineItem, today?: string): string {
  const spec = item.specNote ? `（${item.specNote}）` : ''
  const deadline = item.neededBy ? `，請於 ${formatDay(item.neededBy)}前送到工地${lineItemOverdue(item, today) ? '（已過期限）' : ''}` : ''
  return `・${item.name}${quantityText(item.quantity)}${spec}${deadline}`
}

export function clientItemsReminder(caseData: MessageCase, items: LineItem[], today?: string): string {
  const timing = items.some((item) => lineItemOverdue(item, today)) ? '已到或快到' : '快到'
  return [
    `${clientGreeting(caseData)}，「${caseData.name}」有 ${items.length} 項您自備的物品${timing}送工地的日期了：`,
    ...items.map((item) => clientItemLine(item, today)),
    '買好或送到後，可以在進度連結按「已買」或「已送到工地」，謝謝！',
  ].join('\n')
}
