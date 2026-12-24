import { computeSum, isSum } from './cellSum.ts'
import { halfWidth, parseMoney, parseQuantity } from './format.ts'
import { canMove, moveInSection, type ItemGroup } from './itemGroups.ts'
import { fieldHints, valueHint } from './itemIssues.ts'
import { blankItem, insertInSiteOrder, isUntouchedBlank, sectionOf, type DraftItem, type ItemField } from './items.ts'

export type GridField = 'name' | 'brandModel' | 'note' | 'space' | 'quantity' | 'unit' | 'unitPrice' | 'unitCost'

export type GridPlace = { key: string; field: GridField }

export const gridFieldNames: Record<GridField, string> = {
  name: '項目',
  brandModel: '規格',
  note: '備註',
  space: '空間',
  quantity: '數量',
  unit: '單位',
  unitPrice: '單價',
  unitCost: '成本單價',
}

export type ShownColumns = { note: boolean; cost: boolean }

export function gridFields({ note, cost }: ShownColumns): GridField[] {
  return ['name', 'brandModel', ...(note ? (['note'] as const) : []), 'space', 'quantity', 'unit', 'unitPrice', ...(cost ? (['unitCost'] as const) : [])]
}

type Rows = Pick<ItemGroup, 'section'> & { rows: DraftItem[] }

export function rowBeside(groups: Rows[], key: string, offset: 1 | -1): string | null {
  const keys = groups.flatMap(({ rows }) => rows.map((row) => row.key))
  const at = keys.indexOf(key)
  return at < 0 ? null : (keys[at + offset] ?? null)
}

export type EnterTarget = { key: string } | { addTo: string } | null

export function afterEnter(groups: Rows[], key: string): EnterTarget {
  const group = groups.find(({ rows }) => rows.some((row) => row.key === key))
  if (!group) {
    return null
  }
  const at = group.rows.findIndex((row) => row.key === key)
  const next = group.rows[at + 1]
  if (next) {
    return { key: next.key }
  }
  return isUntouchedBlank(group.rows[at]) ? null : { addTo: group.section }
}

export type TabTarget = GridPlace | { addTo: string } | null

export function cellAfterTab(groups: Rows[], fields: GridField[], { key, field }: GridPlace, step: 1 | -1): TabTarget {
  const beside = fields[fields.indexOf(field) + step]
  if (beside) {
    return { key, field: beside }
  }
  const row = rowBeside(groups, key, step)
  if (row) {
    return { key: row, field: fields.at(step === 1 ? 0 : -1) ?? field }
  }
  const target = step === 1 ? afterEnter(groups, key) : null
  return target && 'addTo' in target ? target : null
}

export function cellText(item: DraftItem, field: GridField): string {
  if (field === 'quantity') {
    return item.deduction ? `-${item.quantity}` : item.quantity
  }
  return item[field] ?? ''
}

export function cellPatch(field: GridField, text: string, allowDeduction: boolean): Partial<DraftItem> {
  if (field !== 'quantity' || !allowDeduction) {
    return { [field]: text }
  }
  const minus = /^\s*[-－−]/.exec(text)
  return { deduction: minus !== null, quantity: minus ? text.slice(minus[0].length) : text }
}

export function tidyQuantity(text: string): string {
  if (isSum(text)) {
    return computeSum(text, 3) ?? text.trim()
  }
  const cleaned = halfWidth(text).replace(/[,\s]/g, '').replace(/^\./, '0.').replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '')
  return parseQuantity(cleaned) === null ? text.trim() : cleaned
}

const currencyMark = /^(-?)(?:NT\$|NTD|TWD|\$)(-?)/i

export function tidyMoney(text: string): string {
  if (isSum(text)) {
    return computeSum(text, 0) ?? text.trim()
  }
  const compact = halfWidth(text).replace(/[,\s]/g, '')
  if (/^[-–—]*$/.test(compact)) {
    return ''
  }
  const bracketed = /^\((.+)\)$/.exec(compact)
  const cleaned = (bracketed ? `-${bracketed[1]}` : compact).replace(currencyMark, '$1$2').replace(/\.0+(?=元?$)/, '')
  const amount = parseMoney(cleaned)
  return amount === null ? text.trim() : String(amount)
}

export function tidyCell(field: GridField, text: string): string {
  if (text.trim() === '') {
    return ''
  }
  if (field === 'quantity') {
    return tidyQuantity(text)
  }
  return field === 'unitPrice' || field === 'unitCost' ? tidyMoney(text) : text.trim()
}

const grouped = new Intl.NumberFormat('zh-TW', { maximumFractionDigits: 0 })

export function amountText(amount: number): string {
  return grouped.format(amount)
}

export function groupedMoney(text: string): string {
  const amount = text.trim() ? parseMoney(text) : null
  return amount === null ? text : amountText(amount)
}

export function settledPatch(item: DraftItem, field: GridField, allowDeduction: boolean): Partial<DraftItem> | null {
  const text = cellText(item, field)
  const tidy = tidyCell(field, text)
  if (field === 'unitPrice' && allowDeduction && (parseMoney(tidy) ?? 0) < 0) {
    return { unitPrice: tidy.replace('-', ''), deduction: true }
  }
  return tidy === text || field === 'name' ? null : cellPatch(field, tidy, allowDeduction)
}

export function cellIssue(item: DraftItem, field: ItemField, allowDeduction = false): string {
  if (isUntouchedBlank(item)) {
    return ''
  }
  const text = (item[field] ?? '').trim()
  if (field === 'name' || field === 'unit') {
    return text ? '' : fieldHints[field]
  }
  if (!text) {
    return ''
  }
  const value = field === 'quantity' ? parseQuantity(tidyQuantity(text)) : parseMoney(isSum(text) ? tidyMoney(text) : text)
  return value === null || value < 0 || (field === 'quantity' && value === 0) ? valueHint(item, field, allowDeduction) : ''
}

export const checkedFields: ItemField[] = ['name', 'quantity', 'unit', 'unitPrice', 'unitCost']

export function isCheckedField(field: GridField): field is ItemField {
  return (checkedFields as string[]).includes(field)
}

export function addRowTo(items: DraftItem[], section: string): { items: DraftItem[]; key: string } {
  const last = items.findLast((item) => sectionOf(item) === section)
  if (last && isUntouchedBlank(last)) {
    return { items, key: last.key }
  }
  const row = { ...blankItem(last?.trade ?? section), ...(last?.space ? { space: last.space } : {}) }
  return { items: insertInSiteOrder(items, [row]), key: row.key }
}

export function moveToTrade(items: DraftItem[], key: string, trade: string): DraftItem[] {
  const item = items.find((candidate) => candidate.key === key)
  if (!item || sectionOf(item) === sectionOf({ trade })) {
    return items
  }
  return insertInSiteOrder(
    items.filter((other) => other !== item),
    [{ ...item, trade: trade.trim() }],
  )
}

export function renameSection(items: DraftItem[], section: string, trade: string): DraftItem[] {
  return items.map((item) => (sectionOf(item) === section ? { ...item, trade: trade.trim() } : item))
}

export function moveBeside(items: DraftItem[], key: string, target: string, side: 'before' | 'after'): DraftItem[] {
  const item = items.find((candidate) => candidate.key === key)
  const beside = items.find((candidate) => candidate.key === target)
  if (!item || !beside || item === beside) {
    return items
  }
  const rest = items.filter((other) => other !== item)
  const moved = sectionOf(item) === sectionOf(beside) ? item : { ...item, trade: beside.trade }
  return rest.toSpliced(rest.indexOf(beside) + (side === 'after' ? 1 : 0), 0, moved)
}

export function shiftRow(items: DraftItem[], key: string, offset: 1 | -1): DraftItem[] {
  return canMove(items, key, offset) ? moveInSection(items, key, offset) : items
}
