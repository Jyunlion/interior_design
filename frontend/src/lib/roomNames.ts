import type { Measurement } from '../api/types.ts'

type RoomType = 'bath' | 'kitchen' | 'balcony' | 'entry' | 'corridor' | 'living' | 'dining' | 'study' | 'storage' | 'closet' | 'master' | 'second'

const roomPatterns: [RegExp, RoomType[]][] = [
  [/浴|廁|衛生間|洗手間/, ['bath']],
  [/廚/, ['kitchen']],
  [/陽台|陽臺|露台|露臺/, ['balcony']],
  [/玄關/, ['entry']],
  [/走道|走廊/, ['corridor']],
  [/客廳|客餐/, ['living']],
  [/餐廳|餐廚/, ['dining']],
  [/書房/, ['study']],
  [/儲藏|儲物/, ['storage']],
  [/更衣/, ['closet']],
  [/主臥/, ['master']],
  [/次臥|客房|小孩房|兒童房|孝親房|長輩房/, ['second']],
  [/臥室|臥房|房間/, ['master', 'second']],
]

const bedroomTypes = new Set<RoomType>(['master', 'second'])

function roomTypes(name: string): Set<RoomType> {
  const types = roomPatterns.filter(([pattern]) => pattern.test(name)).flatMap(([, matched]) => matched)
  return new Set(types.includes('bath') ? types.filter((type) => !bedroomTypes.has(type)) : types)
}

export function roomsNamedIn(itemName: string, spaces: Pick<Measurement, 'name'>[]): number[] | null {
  const wanted = roomTypes(itemName)
  if (wanted.size === 0) {
    return null
  }
  return spaces.flatMap((space, index) => ([...roomTypes(space.name)].some((type) => wanted.has(type)) ? [index] : []))
}

export function isWetOrOutdoor(space: string): boolean {
  const types = roomTypes(space)
  return types.has('bath') || types.has('balcony')
}
