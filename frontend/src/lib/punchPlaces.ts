export type PlaceGroup<Item> = { name: string; items: Item[] }

export function itemsByPlace<Item extends { location: string }>(items: Item[], unplaced: string): PlaceGroup<Item>[] {
  const groups = new Map<string, Item[]>()
  for (const item of items) {
    const name = item.location.trim() || unplaced
    groups.set(name, [...(groups.get(name) ?? []), item])
  }
  return [...groups].map(([name, own]) => ({ name, items: own }))
}
