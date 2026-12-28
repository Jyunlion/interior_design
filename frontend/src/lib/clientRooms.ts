import { groupBySpace } from './clientList.ts'

type Placed = { id: number; space: string }

export type LineMark = 'new' | 'changed'

export type Room<L> = { space: string; lines: L[]; marks: Record<number, LineMark>; changes: number }

export const fewLines = 10

export function listRooms<L extends Placed>(lines: L[], base: L[] | undefined, changes: (before: L[], after: L[]) => string[]): Room<L>[] {
  const before = new Map((base ?? []).map((line) => [line.id, line]))
  const after = new Map(lines.map((line) => [line.id, line]))

  function markOf(line: L): LineMark | undefined {
    const previous = before.get(line.id)
    if (!previous) {
      return 'new'
    }
    return changes([previous], [line]).length > 0 ? 'changed' : undefined
  }

  return groupBySpace(lines).map(({ space, lines: grouped }) => {
    const marks: Record<number, LineMark> = {}
    for (const line of base ? grouped : []) {
      const mark = markOf(line)
      if (mark) {
        marks[line.id] = mark
      }
    }
    const gone = (base ?? []).filter((line) => line.space === space && after.get(line.id)?.space !== space).length
    return { space, lines: grouped, marks, changes: Object.keys(marks).length + gone }
  })
}

type Shown = { revised: boolean; awaiting: boolean; opened: string[]; notes: Record<string, string> }

export function roomsOpenAtFirst(rooms: Room<Placed>[], { revised, awaiting, opened, notes }: Shown): string[] {
  const spaces = rooms.map(({ space }) => space)
  const noted = rooms.filter(({ lines }) => lines.some(({ id }) => notes[id] !== undefined)).map(({ space }) => space)
  if (revised) {
    return spaces.filter((space) => noted.includes(space) || rooms.some((room) => room.space === space && room.changes > 0))
  }
  if (rooms.reduce((sum, { lines }) => sum + lines.length, 0) <= fewLines) {
    return spaces
  }
  const next = awaiting ? spaces.find((space) => !opened.includes(space)) : undefined
  return spaces.filter((space) => space === next || noted.includes(space))
}

export function nextUnopened(spaces: string[], opened: string[], from: string): string | undefined {
  const start = spaces.indexOf(from) + 1
  return [...spaces.slice(start), ...spaces.slice(0, start)].find((space) => !opened.includes(space))
}
