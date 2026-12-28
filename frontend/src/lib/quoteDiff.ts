import type { QuoteDiffItem, QuoteVersionDiff } from '../api/types.ts'
import { formatMoney, formatQuantity, unbrokenMoney } from './format.ts'
import { spaceLabel } from './itemSpaces.ts'

const maxAdjustments = 3

type Adjustment = { text: string; size: number }

export function totalDeltaText(delta: number): string {
  if (delta === 0) {
    return '總計和上一版相同'
  }
  return `比上一版${delta > 0 ? '多' : '少'} ${formatMoney(Math.abs(delta))}`
}

export function signedMoney(amount: number): string {
  return amount > 0 ? `+${unbrokenMoney(amount)}` : unbrokenMoney(amount).replace(/^-/, '−')
}

export type WordingPiece = { text: string; changed: boolean }

export function wordingPieces(before: string, after: string): { before: WordingPiece[]; after: WordingPiece[] } {
  const [was, now] = [[...before], [...after]]
  const shorter = Math.min(was.length, now.length)
  let head = 0
  while (head < shorter && was[head] === now[head]) {
    head++
  }
  let tail = 0
  while (tail < shorter - head && was[was.length - 1 - tail] === now[now.length - 1 - tail]) {
    tail++
  }
  while (head > 0 && /\d/.test(was[head - 1]) && (/\d/.test(was[head] ?? '') || /\d/.test(now[head] ?? ''))) {
    head--
  }
  while (tail > 0 && /\d/.test(was[was.length - tail]) && (/\d/.test(was[was.length - tail - 1] ?? '') || /\d/.test(now[now.length - tail - 1] ?? ''))) {
    tail--
  }
  const pieces = (chars: string[]) =>
    [
      { text: chars.slice(0, head).join(''), changed: false },
      { text: chars.slice(head, chars.length - tail).join(''), changed: true },
      { text: chars.slice(chars.length - tail).join(''), changed: false },
    ].filter(({ text }) => text !== '')
  return { before: pieces(was), after: pieces(now) }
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

export function installmentsReplanned({ installments }: QuoteVersionDiff): boolean {
  return Boolean(installments && installments.added.length + installments.removed.length + installments.changed.length > 0)
}

export function nothingChanged(diff: QuoteVersionDiff): boolean {
  return !diff.installments && diff.added.length + diff.removed.length + diff.changed.length === 0 && diff.discountBefore === diff.discountAfter && !designCreditChanged(diff) && !taxToggled(diff) && !diff.termsChanged && !diff.exclusions
}

export function removedItems({ removed }: QuoteVersionDiff): { later: QuoteDiffItem[]; gone: QuoteDiffItem[] } {
  return { later: removed.filter(({ later }) => later), gone: removed.filter(({ later }) => !later) }
}

function itemAdjustments(diff: QuoteVersionDiff): Adjustment[] {
  return [
    ...diff.changed.map(({ before, after }) => ({ text: changedText(before, after), size: Math.abs(after.amount - before.amount) })),
    ...diff.added.map((item) => ({ text: `新增 ${item.name}`, size: Math.abs(item.amount) })),
    ...removedItems(diff).gone.map((item) => ({ text: `刪除 ${item.name}`, size: Math.abs(item.amount) })),
  ]
}

function wordingText(diff: QuoteVersionDiff): string {
  const onlyMoved = diff.exclusions?.moved && !diff.terms
  const changed = [diff.exclusions && '不含的項目', diff.termsChanged && !onlyMoved && '備註與條款', installmentsReplanned(diff) && '付款分期'].filter(Boolean)
  return changed.length > 0 ? `改了${changed.join('、')}` : ''
}

function listed(texts: string[]): string {
  const more = texts.length > maxAdjustments ? `等 ${texts.length} 項` : ''
  return `${texts.slice(0, maxAdjustments).join('、')}${more}`
}

function laterText(diff: QuoteVersionDiff): string {
  const { later } = removedItems(diff)
  return later.length > 0 ? `之後再做：${listed([...later].sort((a, b) => b.amount - a.amount).map(({ name }) => name))}` : ''
}

export function quoteDiffSummary(diff: QuoteVersionDiff): string {
  const head = `這版${totalDeltaText(diff.totalDelta)}`
  const later = laterText(diff)
  const discount = diff.discountBefore === diff.discountAfter ? '' : discountText(diff)
  const credit = designCreditChanged(diff) ? [{ text: designCreditText(diff), size: Math.abs((diff.designCreditAfter ?? 0) - (diff.designCreditBefore ?? 0)) }] : []
  const tax = taxToggled(diff) ? [{ text: taxText(diff), size: Math.abs((diff.taxAfter ?? 0) - (diff.taxBefore ?? 0)) }] : []
  const wording = wordingText(diff)
  const alsoWording = wording && `，也${wording}`
  const items = itemAdjustments(diff)
  if (items.length === 0 && !later) {
    const pricing = [discount, ...[...credit, ...tax].map(({ text }) => text)].filter(Boolean).join('、')
    return pricing ? `${head}，${pricing}${alsoWording}` : wording && `${head}，${wording}`
  }
  const ranked = [...items, ...credit, ...tax].sort((a, b) => b.size - a.size).map(({ text }) => text)
  const changes = [ranked.length > 0 && `主要調整：${listed(ranked)}`, later, discount].filter(Boolean).join('；')
  return `${head}，${changes}${alsoWording}`
}
