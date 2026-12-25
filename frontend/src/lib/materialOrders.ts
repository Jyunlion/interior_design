import type { Case, CaseSummary, ExpenseInput, MaterialOrder, MaterialOrderInput, MaterialOrderWarning, Selection } from '../api/types.ts'
import { formatDay } from './schedule.ts'
import { daysBetween } from './todos.ts'

export const materialOrdersAnchor = 'material-orders'
export const materialOrdersPagePath = '/materials'
export const maxMaterialOrderItem = 100

type WarnedOrder = Pick<MaterialOrder, 'warnings' | 'arrivedOn' | 'expectedOn' | 'crewStartsOn' | 'trade'>

export function materialOrderArrived(order: Pick<MaterialOrder, 'arrivedOn'>): boolean {
  return order.arrivedOn !== ''
}

export function hasWarning(order: Pick<MaterialOrder, 'warnings'>, warning: MaterialOrderWarning): boolean {
  return order.warnings.includes(warning)
}

function earliestArrival(order: Pick<MaterialOrder, 'expectedOn'>, today: string): string {
  return order.expectedOn > today ? order.expectedOn : today
}

export function materialOrderHoldsUpCrew(order: WarnedOrder, today: string): boolean {
  if (materialOrderArrived(order)) {
    return false
  }
  return hasWarning(order, 'late_for_crew') || (order.crewStartsOn !== '' && order.crewStartsOn <= earliestArrival(order, today))
}

export function materialOrderCrewDay(order: Pick<MaterialOrder, 'crewStartsOn' | 'trade'>): string {
  return order.crewStartsOn && `${order.trade} ${formatDay(order.crewStartsOn)}進場`
}

export function materialOrderAlert(order: WarnedOrder, today: string): string {
  if (materialOrderHoldsUpCrew(order, today)) {
    const lateDays = daysBetween(order.crewStartsOn, earliestArrival(order, today))
    const dated = order.expectedOn >= today
    const late = dated ? `晚 ${lateDays} 天到` : `已經晚 ${lateDays} 天`
    return `${materialOrderCrewDay(order)}，${lateDays > 0 ? late : dated ? '當天才到' : '還沒到'}`
  }
  if (hasWarning(order, 'overdue')) {
    return [`逾期未到 ${daysBetween(order.expectedOn, today)} 天`, materialOrderCrewDay(order)].filter(Boolean).join('，')
  }
  return ''
}

export function materialOrderToInput({ item, vendor, note, trade, orderedOn, expectedOn, selectionId }: MaterialOrder): MaterialOrderInput {
  return { item, vendor, note, trade, orderedOn, expectedOn, selectionId }
}

export function materialOrderDay(order: Pick<MaterialOrder, 'expectedOn' | 'arrivedOn'>, today: string): string {
  if (materialOrderArrived(order)) {
    return `${formatDay(order.arrivedOn)}到貨`
  }
  if (!order.expectedOn) {
    return '到貨日未定'
  }
  return `${order.expectedOn < today ? '原訂 ' : ''}${formatDay(order.expectedOn)}到`
}

export function materialOrderDatesLine(order: Pick<MaterialOrder, 'orderedOn' | 'expectedOn' | 'arrivedOn' | 'trade'>): string {
  if (materialOrderArrived(order)) {
    return `${formatDay(order.arrivedOn)}到貨`
  }
  return [`${formatDay(order.orderedOn)}下訂`, order.expectedOn && `預計 ${formatDay(order.expectedOn)}到`, order.trade && `${order.trade}用`].filter(Boolean).join('・')
}

export function vendorDeliveryMessage(caseData: Pick<Case, 'name' | 'address'>, order: MaterialOrder): string {
  const greeting = order.vendor.trim() ? `${order.vendor.trim()}您好` : '您好'
  const note = order.note ? `（${order.note}）` : ''
  const timing = [`${formatDay(order.orderedOn)}下訂`, order.expectedOn && `原本預計 ${formatDay(order.expectedOn)}到`].filter(Boolean).join('，')
  const ask = order.crewStartsOn
    ? `${order.trade}師傅 ${formatDay(order.crewStartsOn)}進場，麻煩幫忙確認能不能在那之前送到，謝謝！`
    : '麻煩回覆可以送到的日期，謝謝！'
  const lines = [`${greeting}，想確認「${caseData.name}」訂的 ${order.item}${note} 預計到貨日。`, `${timing}。${ask}`]
  if (caseData.address.trim()) {
    lines.push(`送貨地點：${caseData.address.trim()}`)
  }
  return lines.join('\n')
}

export function selectionOrderItem(selection: Pick<Selection, 'item' | 'spec'>): string {
  return [selection.item, selection.spec].map((part) => part.trim()).filter(Boolean).join(' ').slice(0, maxMaterialOrderItem)
}

export function materialOrderAlertCount(summary: CaseSummary): number {
  return (summary.materialOrdersOverdue ?? 0) + (summary.materialOrdersLate ?? 0)
}

export function materialOrderCasePath(caseId: number): string {
  return `/cases/${caseId}?tab=selections#${materialOrdersAnchor}`
}

type VendorOrder = Pick<MaterialOrder, 'item' | 'note' | 'orderedOn' | 'expectedOn' | 'trade' | 'crewStartsOn'> & { caseName: string }

function vendorOrderLine(order: VendorOrder, index: number): string {
  const note = order.note ? `（${order.note}）` : ''
  const timing = [`${formatDay(order.orderedOn)}下訂`, order.expectedOn ? `原本預計 ${formatDay(order.expectedOn)}到` : '還沒有到貨日']
  if (order.crewStartsOn) {
    timing.push(`${order.trade}師傅 ${formatDay(order.crewStartsOn)}進場`)
  }
  return `${index + 1}. ${order.caseName}：${order.item}${note}，${timing.join('，')}`
}

export function vendorBatchMessage(vendor: string, orders: VendorOrder[]): string {
  return [`${vendor}您好，想確認下面這幾筆訂貨的到貨日：`, ...orders.map(vendorOrderLine), '麻煩回覆各筆可以送到的日期，有師傅進場的請盡量在進場前送到，謝謝！'].join('\n')
}

export function materialOrderCanExpense(order: Pick<MaterialOrder, 'arrivedOn' | 'expenseId'>): boolean {
  return materialOrderArrived(order) && order.expenseId === null
}

export function materialOrderExpenseDraft(order: Pick<MaterialOrder, 'item' | 'vendor' | 'note' | 'trade' | 'arrivedOn'>): ExpenseInput {
  return {
    spentOn: order.arrivedOn,
    payee: order.vendor,
    trade: order.trade,
    amount: 0,
    note: order.note ? `${order.item}（${order.note}）` : order.item,
    paid: true,
    paidOn: order.arrivedOn,
    photoIds: [],
    reimbursable: false,
    expectedPayOn: '',
    invoiceNo: '',
  }
}
