import type { QuoteDiffItem, QuoteVersionDiff } from '../api/types.ts'
import { formatMoney, formatQuantity } from './format.ts'

const maxAdjustments = 3

type Adjustment = { text: string; size: number }

export function totalDeltaText(delta: number): string {
  if (delta === 0) {
    return '總計和上一版相同'
  }
  return `比上一版${delta > 0 ? '多' : '少'} ${formatMoney(Math.abs(delta))}`
}

function changedText(before: QuoteDiffItem, after: QuoteDiffItem): string {
  const parts: string[] = []
  if (before.quantityMilli !== after.quantityMilli) {
    parts.push(`數量 ${formatQuantity(before.quantityMilli)}→${formatQuantity(after.quantityMilli)}`)
  }
  if (before.unitPrice !== after.unitPrice) {
    parts.push(`單價 ${formatMoney(before.unitPrice)}→${formatMoney(after.unitPrice)}`)
  }
  return parts.length > 0 ? `${after.name}${parts.join(' ')}` : `調整 ${after.name}`
}

function discountText(diff: QuoteVersionDiff): string {
  return `優惠折讓 ${formatMoney(diff.discountBefore)}→${formatMoney(diff.discountAfter)}`
}

function itemAdjustments(diff: QuoteVersionDiff): Adjustment[] {
  return [
    ...diff.changed.map(({ before, after }) => ({ text: changedText(before, after), size: Math.abs(after.amount - before.amount) })),
    ...diff.added.map((item) => ({ text: `新增 ${item.name}`, size: Math.abs(item.amount) })),
    ...diff.removed.map((item) => ({ text: `刪除 ${item.name}`, size: Math.abs(item.amount) })),
  ]
}

export function quoteDiffSummary(diff: QuoteVersionDiff): string {
  const items = itemAdjustments(diff)
  const discountChanged = diff.discountBefore !== diff.discountAfter
  const head = `這版${totalDeltaText(diff.totalDelta)}`
  if (items.length === 0) {
    return discountChanged ? `${head}，${discountText(diff)}` : ''
  }
  const discount = discountChanged ? [{ text: discountText(diff), size: Math.abs(diff.discountAfter - diff.discountBefore) }] : []
  const ranked = [...items, ...discount].sort((a, b) => b.size - a.size)
  const shown = ranked.slice(0, maxAdjustments).map((adjustment) => adjustment.text).join('、')
  const more = ranked.length > maxAdjustments ? `等 ${ranked.length} 項` : ''
  return `${head}，主要調整：${shown}${more}`
}
