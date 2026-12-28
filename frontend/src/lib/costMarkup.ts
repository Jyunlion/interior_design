import { parseMoney, parseWholeNumber } from './format.ts'
import type { DraftItem } from './items.ts'

export const maxMarkupPercent = 300
const tenDollarsFrom = 1000

export type MarkupLine = { key: string; label: string; cost: number; price: number }

export function markupLines(drafts: DraftItem[]): MarkupLine[] {
  return drafts.flatMap(({ key, name, space, deduction, unitCost, unitPrice }) => {
    const cost = parseMoney(unitCost ?? '') ?? 0
    return deduction || cost <= 0 ? [] : [{ key, label: [space, name.trim() || '未命名項目'].filter(Boolean).join('・'), cost, price: parseMoney(unitPrice) ?? 0 }]
  })
}

export function firstPicked(lines: MarkupLine[]): string[] {
  const unpriced = lines.filter(({ price }) => price === 0)
  return (unpriced.length > 0 ? unpriced : lines).map(({ key }) => key)
}

export function parseMarkup(text: string): { percent: number | null; problem: string } {
  const typed = text.trim().replace(/^[+＋]/, '').replace(/[%％]$/, '')
  if (!typed) {
    return { percent: null, problem: '' }
  }
  const percent = parseWholeNumber(typed)
  return percent === null || percent < 1 || percent > maxMarkupPercent ? { percent: null, problem: `請填 1 到 ${maxMarkupPercent} 的整數，加兩成就填 20` } : { percent, problem: '' }
}

export function markedUpPrice(cost: number, percent: number): number {
  const price = Math.ceil((cost * (100 + percent)) / 100)
  return price >= tenDollarsFrom ? Math.ceil(price / 10) * 10 : price
}

export function marginOfMarkup(percent: number): number {
  return Math.round((percent * 100) / (100 + percent))
}

export function markUpDrafts(drafts: DraftItem[], picked: readonly string[], percent: number): { drafts: DraftItem[]; count: number } {
  const costs = new Map(markupLines(drafts).map(({ key, cost }) => [key, cost]))
  let count = 0
  const priced = drafts.map((item) => {
    const cost = costs.get(item.key)
    if (cost === undefined || !picked.includes(item.key) || parseMoney(item.unitPrice) === markedUpPrice(cost, percent)) {
      return item
    }
    count++
    return { ...item, unitPrice: String(markedUpPrice(cost, percent)) }
  })
  return { drafts: priced, count }
}
