import type { CaseDocument, LineItemView } from '../api/types.ts'
import { lineAmount } from './format.ts'

export type ItemCost = { cost: number; uncosted: number }

export function itemsCost(items: LineItemView[]): ItemCost {
  return items.reduce<ItemCost>(
    (total, item) =>
      item.unitCost === undefined || item.unitCost === 0
        ? { ...total, uncosted: total.uncosted + 1 }
        : { ...total, cost: total.cost + lineAmount(item.quantityMilli, item.unitCost) },
    { cost: 0, uncosted: 0 },
  )
}

export function latestDocuments(documents: CaseDocument[]): CaseDocument[] {
  return documents.filter((document) => document.latest)
}

export function peerShareMessage(caseName: string, url: string): string {
  return `${caseName} 的案件資料（唯讀，含報價成本與收支），請勿轉傳給業主：\n${url}`
}
