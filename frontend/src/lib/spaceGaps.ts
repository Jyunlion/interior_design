import { foldText } from './clientList.ts'
import { draftAmount, type DraftItem } from './items.ts'
import { usesSpaces } from './itemSpaces.ts'
import { roomsNamedIn } from './roomNames.ts'

const usualRooms = ['主臥', '次臥', '客廳', '餐廳', '廚房', '玄關', '書房', '浴室', '主浴', '客浴', '陽台', '走道', '更衣室', '小孩房', '兒童房', '孝親房', '長輩房', '客房', '儲藏室']

export type SpaceOffer = { key: string; name: string; space: string }

export type SpaceGaps = { count: number; amount: number; share: number; offers: SpaceOffer[] }

function roomKey(text: string): string {
  return foldText(text).replaceAll('臺', '台')
}

function leadingSpace(name: string, spaces: string[]): string {
  const key = roomKey(name)
  const leading = (rooms: string[]) => rooms.filter((room) => room !== '' && key.startsWith(roomKey(room)) && roomKey(room) !== key).toSorted((a, b) => b.length - a.length)[0]
  const known = leading(spaces)
  const room = known ?? leading(usualRooms)
  if (!room || roomsNamedIn(key.slice(roomKey(room).length), []) !== null) {
    return ''
  }
  if (known) {
    return known
  }
  const alike = spaces.filter((space) => roomKey(space).startsWith(roomKey(room)))
  return alike.length > 1 ? '' : (alike[0] ?? room)
}

export function spaceGaps(items: DraftItem[], known: string[]): SpaceGaps | null {
  const named = items.filter((item) => item.name.trim())
  const unplaced = named.filter((item) => !item.space?.trim())
  const spaces = [...new Set([...known, ...named.map((item) => item.space ?? '')].map((space) => space.trim()).filter(Boolean))]
  const offers = unplaced.flatMap((item) => {
    const space = leadingSpace(item.name, spaces)
    return space ? [{ key: item.key, name: item.name.trim(), space }] : []
  })
  if (unplaced.length === 0 || (offers.length === 0 && !usesSpaces(named))) {
    return null
  }
  const amount = unplaced.reduce((sum, item) => sum + draftAmount(item), 0)
  const total = named.reduce((sum, item) => sum + draftAmount(item), 0)
  return { count: unplaced.length, amount, share: total > 0 ? Math.round((amount / total) * 100) : 0, offers }
}

export function withOfferedSpaces(items: DraftItem[], offers: SpaceOffer[]): DraftItem[] {
  const spaces = new Map(offers.map(({ key, space }) => [key, space]))
  return items.map((item) => (spaces.has(item.key) ? { ...item, space: spaces.get(item.key) } : item))
}
