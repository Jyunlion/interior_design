import { foldText } from './clientList.ts'
import { clientOrder, draftAmount, insertInSiteOrder, isUnpriced, isUntouchedBlank, lacksQuantity, sectionOf, sectionsOf, type DraftItem } from './items.ts'

export const openAllUpTo = 10

export type HeldItem = { key: string; section: string }

export type ItemGroup = { section: string; items: DraftItem[]; count: number; subtotal: number; unpriced: number; withoutQuantity: number }

export function groupItems(items: DraftItem[], held: HeldItem | null = null): ItemGroup[] {
  const placed = items.map((item) => ({ item, trade: held?.key === item.key ? held.section : item.trade }))
  const ordered = clientOrder(placed)
  return sectionsOf(ordered).map((section) => {
    const members = ordered.filter((entry) => sectionOf(entry) === section).map(({ item }) => item)
    return {
      section,
      items: members,
      count: members.filter((item) => !isUntouchedBlank(item)).length,
      subtotal: members.reduce((sum, item) => sum + draftAmount(item), 0),
      unpriced: members.filter(isUnpriced).length,
      withoutQuantity: members.filter(lacksQuantity).length,
    }
  })
}

export function settleHeld(items: DraftItem[], held: HeldItem | null): DraftItem[] {
  const item = held && items.find(({ key }) => key === held.key)
  if (!item || sectionOf(item) === held.section) {
    return items
  }
  const at = items.indexOf(item)
  const rest = items.toSpliced(at, 1)
  return insertInSiteOrder(rest, [item])
}

function neighbour(items: DraftItem[], key: string, offset: 1 | -1): number {
  const at = items.findIndex((item) => item.key === key)
  const section = sectionOf(items[at])
  for (let index = at + offset; index >= 0 && index < items.length; index += offset) {
    if (sectionOf(items[index]) === section) {
      return index
    }
  }
  return -1
}

export function canMove(items: DraftItem[], key: string, offset: 1 | -1): boolean {
  return neighbour(items, key, offset) >= 0
}

export function moveInSection(items: DraftItem[], key: string, offset: 1 | -1): DraftItem[] {
  const from = items.findIndex((item) => item.key === key)
  const to = neighbour(items, key, offset)
  return to < 0 ? items : items.with(from, items[to]).with(to, items[from])
}

export function moveSection(items: DraftItem[], section: string, offset: 1 | -1): DraftItem[] {
  const sections = sectionsOf(items)
  const from = sections.indexOf(section)
  const to = from + offset
  if (from < 0 || to < 0 || to >= sections.length) {
    return items
  }
  return sections
    .with(from, sections[to])
    .with(to, section)
    .flatMap((name) => items.filter((item) => sectionOf(item) === name))
}

export function matchesSearch(item: DraftItem, query: string): boolean {
  const wanted = foldText(query)
  return [item.name, item.trade, item.space ?? '', item.brandModel].some((text) => foldText(text).includes(wanted))
}
