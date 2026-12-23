import { foldText, wholeHome } from './clientList.ts'

export const unassignedSpace = `${wholeHome}／未分`
export const maxItemSpace = 20

type Placed = { space?: string }

export function spaceLabel(space?: string): string {
  return space?.trim() || unassignedSpace
}

export function placedName({ space, name }: Placed & { name: string }): string {
  return space ? `${space}・${name}` : name
}

export function usesSpaces(items: Placed[]): boolean {
  return items.some((item) => item.space?.trim())
}

export type SpaceGroup<T> = { space: string; items: T[]; subtotal: number }

export function groupItemsBySpace<T extends Placed & { amount: number }>(items: T[]): SpaceGroup<T>[] {
  const groups = new Map<string, SpaceGroup<T>>()
  for (const item of items) {
    const key = foldText(item.space ?? '')
    const group = groups.get(key) ?? { space: spaceLabel(item.space), items: [], subtotal: 0 }
    group.items.push(item)
    group.subtotal += item.amount
    groups.set(key, group)
  }
  const unassigned = groups.get('')
  groups.delete('')
  return [...groups.values(), ...(unassigned ? [unassigned] : [])]
}

export function itemSpaceChoices(items: { key: string; space?: string }[], current: string, rooms: string[]): string[] {
  const listed = [...rooms, ...items.filter((item) => item.key !== current).map((item) => item.space)].map((name) => foldText(name ?? ''))
  const choices = new Map<string, string>()
  for (const space of [...rooms, ...items.map((item) => item.space)].map((name) => name?.trim() ?? '')) {
    if (space && space !== wholeHome && listed.includes(foldText(space)) && !choices.has(foldText(space))) {
      choices.set(foldText(space), space)
    }
  }
  return [...choices.values()]
}

export function measuredSpace(current: string | undefined, measured: string[], rooms: string[]): string {
  if (measured.length === 1) {
    return measured[0]
  }
  return current && !rooms.includes(current) ? current : ''
}
