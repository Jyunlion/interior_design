import type { GridField, GridPlace } from './itemGrid.ts'
import { parseMoney, parseQuantity } from './format.ts'
import { clientOrder, isUntouchedBlank, sectionOf, type DraftItem } from './items.ts'

export type ItemHistory = { past: DraftItem[][]; future: DraftItem[][]; shown: DraftItem[]; step: string }

const deepest = 100

export function startHistory(items: DraftItem[]): ItemHistory {
  return { past: [], future: [], shown: items, step: '' }
}

function contentOf(items: DraftItem[]): string {
  return JSON.stringify(
    clientOrder(items.filter((item) => !isUntouchedBlank(item))).map((item) => [
      item.trade.trim(),
      item.name.trim(),
      item.unit.trim(),
      parseQuantity(item.quantity) ?? item.quantity,
      parseMoney(item.unitPrice) ?? item.unitPrice,
      item.unitCost?.trim() ? (parseMoney(item.unitCost) ?? item.unitCost) : 0,
      item.brandModel.trim(),
      item.note.trim(),
      item.deduction,
      item.space?.trim() ?? '',
      item.selectionId ?? 0,
      [item.outlet, item.cabinet, item.light, item.surface].map((source) => source && [source.kind, source.count]),
    ]),
  )
}

function sameContent(a: DraftItem[], b: DraftItem[]): boolean {
  return a === b || contentOf(a) === contentOf(b)
}

export function record(history: ItemHistory, items: DraftItem[], step = ''): ItemHistory {
  if (items === history.shown) {
    return history
  }
  if (step !== '' && step === history.step) {
    return { ...history, shown: items, future: [] }
  }
  if (sameContent(history.shown, items)) {
    return { ...history, shown: items }
  }
  return { past: [...history.past, history.shown].slice(-deepest), future: [], shown: items, step }
}

function lastUnlike(steps: DraftItem[][], shown: DraftItem[]): number {
  return steps.findLastIndex((items) => !sameContent(items, shown))
}

export function goBack(history: ItemHistory): ItemHistory | null {
  const at = lastUnlike(history.past, history.shown)
  return at < 0 ? null : { past: history.past.slice(0, at), future: [...history.future, history.shown], shown: history.past[at], step: '' }
}

export function goForward(history: ItemHistory): ItemHistory | null {
  const at = lastUnlike(history.future, history.shown)
  return at < 0 ? null : { past: [...history.past, history.shown], future: history.future.slice(0, at), shown: history.future[at], step: '' }
}

const comparedFields: GridField[] = ['name', 'brandModel', 'note', 'space', 'quantity', 'unit', 'unitPrice', 'unitCost']

export function changedPlace(from: DraftItem[], to: DraftItem[]): GridPlace | null {
  const before = new Map(from.map((item) => [item.key, item]))
  for (const item of to) {
    const old = before.get(item.key)
    if (!old) {
      return { key: item.key, field: 'name' }
    }
    const field = comparedFields.find((name) => (old[name] ?? '') !== (item[name] ?? '')) ?? (old.deduction !== item.deduction ? 'quantity' : sectionOf(old) !== sectionOf(item) ? 'name' : undefined)
    if (field) {
      return { key: item.key, field }
    }
  }
  const [was, now] = [clientOrder(from), clientOrder(to)]
  const at = was.findIndex((item, index) => item.key !== now[index]?.key)
  const beside = now[at] ?? now.at(-1)
  return at < 0 || !beside ? null : { key: beside.key, field: 'name' }
}
