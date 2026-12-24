import type { DraftItem } from './items.ts'

export type AddSession = { keys: string[]; byCatalog: Record<number, string[]>; notice: string }

export const newSession: AddSession = { keys: [], byCatalog: {}, notice: '' }

export function stillThere({ keys, byCatalog, notice }: AddSession, items: DraftItem[]): AddSession {
  const present = (key: string) => items.some((item) => item.key === key)
  return { keys: keys.filter(present), byCatalog: Object.fromEntries(Object.entries(byCatalog).map(([id, added]) => [id, added.filter(present)])), notice }
}

export function withCatalogItem(session: AddSession, catalogId: number, key: string): AddSession {
  return { keys: [...session.keys, key], byCatalog: { ...session.byCatalog, [catalogId]: [...(session.byCatalog[catalogId] ?? []), key] }, notice: '' }
}

export function withNewItems(session: AddSession, before: DraftItem[], after: DraftItem[], notice: string): AddSession {
  const known = new Set(before.map(({ key }) => key))
  return { ...session, keys: [...session.keys, ...after.filter(({ key }) => !known.has(key)).map(({ key }) => key)], notice }
}
