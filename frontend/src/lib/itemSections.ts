import type { LineItemView } from '../api/types.ts'
import { groupItemsBySpace, usesSpaces } from './itemSpaces.ts'
import { groupByTrade, tradeHeading } from './tradeGroups.ts'

export type ItemsView = 'trade' | 'space'

export type ItemSection = { heading: string; items: LineItemView[]; subtotal: number }

export const itemsViewLabels: Record<ItemsView, string> = { trade: '依工種', space: '依空間' }

export function itemSections(items: LineItemView[], view: ItemsView): ItemSection[] {
  return view === 'space'
    ? groupItemsBySpace(items).map((group) => ({ ...group, heading: group.space }))
    : groupByTrade(items).map((group) => ({ ...group, heading: tradeHeading(group.trade) }))
}

export function firstView(items: LineItemView[], sameAsFirstVersion?: boolean): ItemsView {
  const bySpace = sameAsFirstVersion ?? items.filter((item) => usesSpaces([item])).length * 2 > items.length
  return bySpace && usesSpaces(items) ? 'space' : 'trade'
}

export function totalLabel(total: number, change: boolean, taxed: boolean): string {
  const suffix = taxed ? '（含稅）' : ''
  if (!change || total === 0) {
    return '合計' + suffix
  }
  return (total > 0 ? '合計追加' : '合計減少') + suffix
}
