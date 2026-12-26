import type { DueSelectionOrder, MaterialOrder, SelectionToOrder } from '../api/types.ts'
import { toVendor } from './myWords.ts'
import { addDays, formatDay } from './schedule.ts'
import { daysBetween } from './todos.ts'

export const selectionOrdersAnchor = 'selections-to-order'
export const maxLeadDays = 365

export const soonDays = 3

export function selectionOrdersPath(caseId: number): string {
  return `/cases/${caseId}?tab=selections#${selectionOrdersAnchor}`
}

export type OrderChoice = 'order' | 'crew' | 'later'

export function defaultChoice(selection: Pick<SelectionToOrder, 'priceUnsigned' | 'previouslyItem' | 'changing'>): OrderChoice {
  return selection.changing || selection.priceUnsigned || selection.previouslyItem ? 'later' : 'order'
}

export type VendorGroup<T> = { vendor: string; orders: T[] }

export function groupByVendor<T extends { vendor: string }>(orders: T[]): VendorGroup<T>[] {
  const groups = new Map<string, VendorGroup<T>>()
  for (const order of orders) {
    const vendor = order.vendor.trim()
    const group = groups.get(vendor) ?? { vendor, orders: [] }
    group.orders.push(order)
    groups.set(vendor, group)
  }
  return [...groups.values()]
}

export type OrderDay = { text: string; urgent: boolean }

export function orderDay(selection: Pick<SelectionToOrder, 'trade' | 'crewStartsOn' | 'orderBy' | 'leadDays' | 'inStock'>, today: string): OrderDay {
  const { trade, crewStartsOn, orderBy, leadDays, inStock } = selection
  if (!trade) {
    return { text: '沒設工種，算不出哪天要訂', urgent: false }
  }
  if (!crewStartsOn) {
    return { text: `還沒排${trade}進場`, urgent: false }
  }
  const starts = `${trade} ${formatDay(crewStartsOn)}進場`
  if (!orderBy) {
    return { text: starts, urgent: false }
  }
  const late = orderBy < today ? `，已晚 ${daysBetween(orderBy, today)} 天` : ''
  return { text: `最晚 ${formatDay(orderBy)}訂${late}（${starts}，${inStock ? '現貨' : `交期 ${leadDays} 天`}）`, urgent: orderBy <= addDays(today, soonDays) }
}

export function earliestOrderDay(orderBy: string, today: string): string {
  return orderBy < today ? `最早的 ${formatDay(orderBy)}就該訂了` : `最早 ${formatDay(orderBy)}前要訂`
}

export function submitLabel(orders: number, crew: number): string {
  if (orders === 0 && crew === 0) {
    return '先勾要訂的材料'
  }
  return [orders > 0 && `建立 ${orders} 筆下訂`, crew > 0 && `${orders > 0 ? '' : '記下 '}${crew} 項師傅自備`].filter(Boolean).join('，')
}

export function parseLeadDays(text: string): number | null {
  const days = /^\d{1,3}$/.test(text.trim()) ? Number(text.trim()) : 0
  return days >= 1 && days <= maxLeadDays ? days : null
}

export function dueSelectionTiming([first]: DueSelectionOrder[], today: string): string {
  if (!first.orderBy) {
    return `${first.trade} ${formatDay(first.crewStartsOn)}進場，還沒填交期`
  }
  return first.orderBy < today ? `${formatDay(first.orderBy)}就該訂了` : `最晚 ${formatDay(first.orderBy)}訂`
}

export function dueSelectionTitle(due: DueSelectionOrder[]): string {
  return due.length === 1 ? `選材該下訂：${due[0].name}` : `選材該下訂 ${due.length} 項`
}

type VendorOrder = Pick<MaterialOrder, 'item' | 'note' | 'crewStartsOn'>

export function vendorOrderMessage(vendor: string, orders: VendorOrder[], address: string): string {
  const lines = orders.map((order, index) => {
    const note = order.note.trim() ? `（${order.note.trim()}）` : ''
    return `${index + 1}. ${order.item}${note}${order.crewStartsOn ? `，${formatDay(order.crewStartsOn)}前要到` : ''}`
  })
  return toVendor(vendor, [
    '想訂下面的材料：',
    ...lines,
    ...(address.trim() ? [`送貨地點：${address.trim()}`] : []),
    '麻煩回覆有沒有貨、哪天可以送到，謝謝！',
  ].join('\n'))
}

export function ordersToSend(orders: MaterialOrder[], today: string): VendorGroup<MaterialOrder>[] {
  return groupByVendor(orders.filter((order) => order.selectionId && !order.selectionState && order.orderedOn === today && !order.arrivedOn && !order.expectedOn))
}

export function orderSelectionNote(order: Pick<MaterialOrder, 'selectionState' | 'selectionNow'>): string {
  switch (order.selectionState) {
    case 'reopened':
      return '業主還在重選這項，先跟廠商說暫緩'
    case 'changed':
      return `業主改選「${order.selectionNow ?? ''}」，要跟廠商改單`
    default:
      return ''
  }
}

export function vendorNames(selections: Pick<SelectionToOrder, 'vendor'>[]): string[] {
  return groupByVendor(selections).map((group) => group.vendor).filter(Boolean)
}
