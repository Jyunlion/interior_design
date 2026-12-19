import type { Case, CaseSummary, MaterialOrder, MaterialOrderWarning, Selection } from '../api/types.ts'
import { formatDay } from './schedule.ts'
import { daysBetween } from './todos.ts'

export const materialOrdersAnchor = 'material-orders'
export const maxMaterialOrderItem = 100

type WarnedOrder = Pick<MaterialOrder, 'warnings' | 'expectedOn' | 'crewStartsOn' | 'trade'>

export function materialOrderArrived(order: Pick<MaterialOrder, 'arrivedOn'>): boolean {
  return order.arrivedOn !== ''
}

export function hasWarning(order: Pick<MaterialOrder, 'warnings'>, warning: MaterialOrderWarning): boolean {
  return order.warnings.includes(warning)
}

export function materialOrderWarningLines(order: WarnedOrder, today: string): string[] {
  const lines: string[] = []
  if (hasWarning(order, 'overdue')) {
    lines.push(`逾期未到 ${daysBetween(order.expectedOn, today)} 天`)
  }
  if (hasWarning(order, 'late_for_crew')) {
    lines.push(`到貨晚於進場：${order.trade} ${formatDay(order.crewStartsOn)}進場`)
  }
  return lines
}

export function materialOrderDatesLine(order: Pick<MaterialOrder, 'orderedOn' | 'expectedOn' | 'arrivedOn' | 'trade'>): string {
  if (materialOrderArrived(order)) {
    return `${formatDay(order.arrivedOn)}到貨`
  }
  return [`${formatDay(order.orderedOn)}下訂`, order.expectedOn && `預計 ${formatDay(order.expectedOn)}到`, order.trade && `${order.trade}用`].filter(Boolean).join('・')
}

export function materialOrdersWarningSummary(orders: Pick<MaterialOrder, 'warnings'>[]): string {
  const overdue = orders.filter((order) => hasWarning(order, 'overdue')).length
  const late = orders.filter((order) => hasWarning(order, 'late_for_crew')).length
  return [overdue > 0 && `${overdue} 項材料逾期未到`, late > 0 && `${late} 項到貨晚於師傅進場`].filter(Boolean).join('、')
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
