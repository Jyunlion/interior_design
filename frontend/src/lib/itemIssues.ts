import { isSum } from './cellSum.ts'
import { parseMoney, parseQuantity } from './format.ts'
import { clientOrder, isUnpriced, isUntouchedBlank, itemProblem, lacksQuantity, unpricedItems, unpricedMessage, type DraftItem, type ItemField } from './items.ts'

export const fieldHints: Record<ItemField, string> = {
  name: '請填項目名稱；不需要這一項，按「⋯」刪除',
  unit: '請填單位',
  quantity: '數量要大於 0，最多三位小數',
  unitPrice: '單價要是整數元，免費贈送請填 0',
  unitCost: '成本單價要是整數元，不確定可以留空',
}

export function isNegative(item: DraftItem, field: string): boolean {
  const value = field === 'quantity' ? parseQuantity(item.quantity) : field === 'unitPrice' ? parseMoney(item.unitPrice) : null
  return value !== null && value < 0
}

export const discountHint = '折抵請填優惠折讓'

export function valueHint(item: DraftItem, field: ItemField, allowDeduction = false): string {
  if (isNegative(item, field)) {
    return `${field === 'quantity' ? '數量' : '單價'}不收負數，${allowDeduction ? '減少的請用「減項」' : discountHint}`
  }
  return field !== 'name' && field !== 'unit' && isSum(item[field] ?? '') ? '算式看不懂，例如 =6000*2' : fieldHints[field]
}

export function fieldIssue(item: DraftItem, field: ItemField, allowDeduction = false): string {
  if (field === 'unitPrice' && isUnpriced(item)) {
    return '送出前要填單價，免費贈送請填 0'
  }
  if (field === 'quantity' && lacksQuantity(item)) {
    return '請填這案的數量'
  }
  return problemFields(item).includes(field) ? valueHint(item, field, allowDeduction) : ''
}

export type WrongCell = { key: string; field: ItemField; label: string; text: string }

function problemText(item: DraftItem, field: ItemField): string {
  if (field === 'name' || field === 'unit') {
    return field === 'name' ? '缺名稱' : '缺單位'
  }
  if (isBlankCell(item, field)) {
    return field === 'quantity' ? '未填數量' : '未填單價'
  }
  if (isNegative(item, field)) {
    return field === 'quantity' ? '數量不收負數' : '單價不收負數'
  }
  return { quantity: '數量要大於 0', unitPrice: '單價要是整數元', unitCost: '成本單價要是整數元' }[field]
}

const sound = { name: '-', unit: '-', quantity: '1', unitPrice: '0', unitCost: '' }

function problemFields(item: DraftItem): ItemField[] {
  return (Object.keys(sound) as ItemField[]).filter((field) => itemProblem({ ...item, ...sound, [field]: item[field] ?? '' }) !== null)
}

export function isBlankCell(item: DraftItem, field: ItemField): boolean {
  return !item[field]?.trim()
}

export function firstMissingField(item: DraftItem): ItemField | undefined {
  return problemFields(item)[0]
}

export function wrongCells(items: DraftItem[]): WrongCell[] {
  return clientOrder(items).flatMap((item, index) =>
    isUntouchedBlank(item) ? [] : problemFields(item).map((field) => ({ key: item.key, field, label: `第 ${index + 1} 項${item.name.trim() ? `「${item.name.trim()}」` : ''}`, text: problemText(item, field) })),
  )
}

const listedCells = 5

export function wrongCellsMessage(items: DraftItem[], wrong = wrongCells(items)): string {
  if (wrong.every(({ field, key }) => field === 'unitPrice' && items.some((item) => item.key === key && isUnpriced(item)))) {
    return unpricedMessage(unpricedItems(items))
  }
  const [first] = wrong
  if (wrong.length === 1) {
    return `${first.label}${first.text}`
  }
  const listed = wrong.slice(0, listedCells).map(({ label, text }) => `${label}${text}`)
  return `還有 ${wrong.length} 格要改：${listed.join('、')}${wrong.length > listed.length ? ` 等 ${wrong.length} 格` : ''}。`
}
