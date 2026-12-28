import type { CrewPriceLine, ShareWorkOrder, ShareWorkOrderTerms } from '../api/types.ts'
import { formatQuantity, formatMoney } from './format.ts'
import { monthDay } from './dateText.ts'
import { stagesText } from './payStages.ts'
import type { PaymentTerms, ShownLine } from './workOrders.ts'

export function quantityText(quantityMilli: number, unit: string): string {
  return `${formatQuantity(quantityMilli)} ${unit}`
}

export function lineTitle(line: Pick<CrewPriceLine, 'name' | 'space'>): string {
  return line.space ? `${line.space}・${line.name}` : line.name
}

export function workOrderTitle(order: { extra: boolean; total: number }): string {
  if (!order.extra) {
    return '發包單'
  }
  return order.total < 0 ? '減作發包單' : '追加發包單'
}

export function materialsText(withMaterials: boolean): string {
  return withMaterials ? '含料' : '不含料'
}

export function orderDatesText({ startsOn, endsOn }: { startsOn: string; endsOn: string }): string {
  if (!startsOn) {
    return ''
  }
  return startsOn === endsOn ? monthDay(startsOn) : `${monthDay(startsOn)}–${monthDay(endsOn)}`
}

export function paymentText({ payment, paymentNote, payStages = [] }: PaymentTerms): string {
  if (payment === 'installments') {
    const stages = stagesText(payStages)
    return `分次付：${stages && paymentNote ? `${stages}（${paymentNote}）` : stages || paymentNote}`
  }
  return payment === 'on_finish' ? '完工一次付' : ''
}

function lineChanges(before: ShownLine[], after: ShownLine[]): string[] {
  const left = [...before]
  const changes: string[] = []
  for (const line of after) {
    const title = lineTitle(line)
    const same = left.findIndex((old) => lineTitle(old) === title)
    if (same < 0) {
      changes.push(`新增：${title} ${quantityText(line.quantityMilli, line.unit)}`)
      continue
    }
    const [old] = left.splice(same, 1)
    const [oldQuantity, quantity] = [old, line].map((shown) => quantityText(shown.quantityMilli, shown.unit))
    if (oldQuantity !== quantity) {
      changes.push(`${title}：${oldQuantity} 改成 ${quantity}`)
    }
    if (old.unitPrice && line.unitPrice && old.unitPrice !== line.unitPrice) {
      changes.push(`${title}單價：${formatMoney(old.unitPrice)} 改成 ${formatMoney(line.unitPrice)}`)
    }
  }
  return [...changes, ...left.map((line) => `拿掉：${lineTitle(line)} ${quantityText(line.quantityMilli, line.unit)}`)]
}

export function workOrderChanges(before: ShareWorkOrderTerms, after: ShareWorkOrderTerms): string[] {
  const reworded = (label: string, old: string, now: string) => (old === now ? [] : [`${label}：${old || '沒寫'} 改成 ${now || '沒寫'}`])
  return [
    ...reworded('合計', formatMoney(before.total), formatMoney(after.total)),
    ...lineChanges(before.lines, after.lines),
    ...reworded('材料', materialsText(before.withMaterials), materialsText(after.withMaterials)),
    ...reworded('日期', orderDatesText(before), orderDatesText(after)),
    ...reworded('付款', paymentText(before), paymentText(after)),
    ...(before.note === after.note ? [] : [after.note ? '備註有改' : '備註拿掉了']),
  ]
}

export function crewOrderWaiting(orders: Pick<ShareWorkOrder, 'confirmedAt' | 'objectedAt'>[]): boolean {
  return orders.some((order) => !order.confirmedAt && !order.objectedAt)
}
