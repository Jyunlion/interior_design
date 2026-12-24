import { isUnpriced, itemProblem, lacksQuantity, type DraftItem, type ItemField } from './items.ts'

export const fieldHints: Record<ItemField, string> = {
  name: '請填項目名稱；不需要這一項，按「⋯」刪除',
  unit: '請填單位',
  quantity: '數量要大於 0，最多三位小數',
  unitPrice: '單價要是整數元，免費贈送請填 0',
  unitCost: '成本單價要是整數元，不確定可以留空',
}

export function fieldIssue(item: DraftItem, field: ItemField): string {
  if (field === 'unitPrice' && isUnpriced(item)) {
    return '送出前要填單價，免費贈送請填 0'
  }
  if (field === 'quantity' && lacksQuantity(item)) {
    return '請填這案的數量'
  }
  return itemProblem(item)?.field === field ? fieldHints[field] : ''
}
