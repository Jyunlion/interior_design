import { foldText, wholeHome } from './clientList.ts'
import { spaceNames } from './measurements.ts'

const enoughRooms = 3

function onceEach(names: string[]): string[] {
  const offered = new Map<string, string>()
  for (const name of names.map((each) => each.trim())) {
    const key = foldText(name).replaceAll('臺', '台')
    if (key && !offered.has(key)) {
      offered.set(key, name)
    }
  }
  return [...offered.values()]
}

export function ownRoomsFirst(rooms: string[]): string[] {
  return onceEach([...rooms.filter((room) => room.trim() !== wholeHome), ...spaceNames])
}

export function roomsToInspect(rooms: string[]): string[] {
  const own = onceEach(rooms.filter((room) => room.trim() !== wholeHome))
  return own.length >= enoughRooms ? own : ownRoomsFirst(own)
}

export const samePlace = (choice: string, place: string) => choice === place.trim()

export function spaceChoices(used: string[], rooms: string[] = []): string[] {
  return [...ownRoomsFirst([...rooms, ...used]), wholeHome]
}
