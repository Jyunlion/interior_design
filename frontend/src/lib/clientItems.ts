import type { ClientItem, ClientItemStatus } from '../api/types.ts'
import { clientGreeting, type MessageCase } from './clientMessages.ts'
import { addDays, formatDay } from './schedule.ts'

export const clientItemDueSoonDays = 3
export const clientItemsAnchor = 'client-items'
export const suggestedLeadDays = 2

export const clientItemStatusLabels: Record<ClientItemStatus, string> = {
  pending: '未買',
  bought: '已買',
  delivered: '已送到工地',
}

type DatedItem = Pick<ClientItem, 'status' | 'neededBy'>
type LineItem = Pick<ClientItem, 'name' | 'quantity' | 'specNote' | 'neededBy'>

export function clientItemDueSoon(item: DatedItem, today: string): boolean {
  return item.status !== 'delivered' && item.neededBy !== '' && item.neededBy <= addDays(today, clientItemDueSoonDays)
}

export function clientItemOverdue(item: DatedItem, today: string): boolean {
  return item.status !== 'delivered' && item.neededBy !== '' && item.neededBy < today
}

export function suggestedNeededBy(startsOn: string): string {
  return addDays(startsOn, -suggestedLeadDays)
}

export function quantityText(quantity: number): string {
  return quantity > 1 ? ` ×${quantity}` : ''
}

export function clientItemLine(item: LineItem): string {
  const spec = item.specNote ? `（${item.specNote}）` : ''
  const deadline = item.neededBy ? `，請於 ${formatDay(item.neededBy)}前送到工地` : ''
  return `・${item.name}${quantityText(item.quantity)}${spec}${deadline}`
}

export function clientItemsReminder(caseData: MessageCase, items: LineItem[]): string {
  return [
    `${clientGreeting(caseData)}，「${caseData.name}」有 ${items.length} 項您自備的物品快到送工地的日期了：`,
    ...items.map(clientItemLine),
    '買好或送到後，可以在進度連結按「已買」或「已送到工地」，謝謝！',
  ].join('\n')
}
