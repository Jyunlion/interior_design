import type { Case, CaseSummary } from '../api/types.ts'

export const selectionPricesAnchor = 'selection-prices'

type Priced = Pick<CaseSummary, 'confirmedQuoteTotal' | 'selectionPrices'>

export function quoteSigned(summary: Pick<CaseSummary, 'confirmedQuoteTotal'> | undefined): boolean {
  return (summary?.confirmedQuoteTotal ?? 0) > 0
}

export function selectionPricesLabel(summaries: Priced[]): string {
  const signed = summaries.filter(quoteSigned).length
  if (signed > 0) {
    return signed === summaries.length ? '業主選的有價差，還沒開變更單' : '業主選的有價差，還沒處理'
  }
  const owed = summaries.flatMap(({ selectionPrices = [] }) => selectionPrices.map((price) => price.owed))
  const compared = owed.length === 0 || (owed.some((amount) => amount > 0) && owed.some((amount) => amount < 0)) ? '和報價有價差' : owed[0] > 0 ? '比報價貴' : '比報價便宜'
  return `業主選的${compared}，還沒放進報價`
}

export function selectionPricesPath({ id, summary }: Pick<Case, 'id' | 'summary'>): string {
  const [first, ...others] = summary.selectionPrices ?? []
  const anchor = first && others.length === 0 && !quoteSigned(summary) ? `selection-${first.id}` : selectionPricesAnchor
  return `/cases/${id}?tab=selections#${anchor}`
}
