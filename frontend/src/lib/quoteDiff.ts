import type { QuoteDiffItem, QuoteVersionDiff } from '../api/types.ts'
import { formatMoney, formatQuantity } from './format.ts'
import { spaceLabel } from './itemSpaces.ts'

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
  if (before.space !== after.space) {
    parts.push(`空間 ${spaceLabel(before.space)}→${spaceLabel(after.space)}`)
  }
  if ((before.brandModel ?? '') !== (after.brandModel ?? '')) {
    parts.push(`品牌型號${after.brandModel ? `改為 ${after.brandModel}` : '拿掉'}`)
  }
  return parts.length > 0 ? `${after.name}${parts.join(' ')}` : `調整 ${after.name}`
}

function discountText(diff: QuoteVersionDiff): string {
  return `優惠折讓 ${formatMoney(diff.discountBefore)}→${formatMoney(diff.discountAfter)}`
}

export function designCreditChanged(diff: QuoteVersionDiff): boolean {
  return (diff.designCreditBefore ?? 0) !== (diff.designCreditAfter ?? 0)
}

export function designCreditText(diff: QuoteVersionDiff): string {
  return `設計費折抵 ${formatMoney(diff.designCreditBefore ?? 0)}→${formatMoney(diff.designCreditAfter ?? 0)}`
}

export function taxToggled(diff: QuoteVersionDiff): boolean {
  return ((diff.taxBefore ?? 0) === 0) !== ((diff.taxAfter ?? 0) === 0)
}

function taxText(diff: QuoteVersionDiff): string {
  return (diff.taxAfter ?? 0) !== 0 ? '加 5% 營業稅' : '改為未稅'
}

export function nothingChanged(diff: QuoteVersionDiff): boolean {
  return itemAdjustments(diff).length === 0 && diff.discountBefore === diff.discountAfter && !designCreditChanged(diff) && !taxToggled(diff) && !diff.termsChanged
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
  const discount = discountChanged ? [{ text: discountText(diff), size: Math.abs(diff.discountAfter - diff.discountBefore) }] : []
  const credit = designCreditChanged(diff) ? [{ text: designCreditText(diff), size: Math.abs((diff.designCreditAfter ?? 0) - (diff.designCreditBefore ?? 0)) }] : []
  const tax = taxToggled(diff) ? [{ text: taxText(diff), size: Math.abs((diff.taxAfter ?? 0) - (diff.taxBefore ?? 0)) }] : []
  const terms = diff.termsChanged ? '，也改了備註與條款' : ''
  if (items.length === 0) {
    const pricing = [...discount, ...credit, ...tax].map((adjustment) => adjustment.text).join('、')
    return pricing ? `${head}，${pricing}${terms}` : diff.termsChanged ? `${head}，改了備註與條款` : ''
  }
  const ranked = [...items, ...discount, ...credit, ...tax].sort((a, b) => b.size - a.size)
  const shown = ranked.slice(0, maxAdjustments).map((adjustment) => adjustment.text).join('、')
  const more = ranked.length > maxAdjustments ? `等 ${ranked.length} 項` : ''
  return `${head}，主要調整：${shown}${more}${terms}`
}
