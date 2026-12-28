import type { Belongings, BelongingKey, Cabinet, CabinetHolds, Need, NeedInput } from '../api/types.ts'
import type { People } from './belongings.ts'
import { type CabinetRoom, ceilingCm, cmPerPiece, type Counted, countCabinet, piecesIn, roughly, type StoredKind } from './cabinetHolds.ts'
import { isRequested } from './cabinets.ts'

type Resident = keyof People

export type StorageRow = {
  key: string
  title: string
  kind: StoredKind
  need: number
  have: number
  owned: number
  asked: boolean
  places: { space: string; amount: number }[]
  place: string
  missing: Cabinet[]
}

const allResidents: Resident[] = ['adults', 'children', 'elders']

const residentRooms: [Resident, RegExp][] = [
  ['children', /小孩|兒童|孩房|兒子|女兒|男孩|女孩|嬰/],
  ['elders', /孝親|長輩|長親|爸媽|父母|爺|奶奶|阿公|阿嬤/],
]

const residentNames: Record<Resident, string> = { adults: '大人', children: '小孩', elders: '長輩' }
const clothesRoom: Record<Resident, string> = { adults: '主臥', children: '小孩房', elders: '孝親房' }
const clothesKeys: Record<Resident, Record<'hanging' | 'folded', BelongingKey>> = {
  adults: { hanging: 'adultHanging', folded: 'adultFolded' },
  children: { hanging: 'childHanging', folded: 'childFolded' },
  elders: { hanging: 'elderHanging', folded: 'elderFolded' },
}

const clothesTitles = { hanging: '要掛的衣服', folded: '要摺的衣服' }

const homeRows: { kind: Exclude<StoredKind, 'hanging' | 'folded'>; title: string; usual: RegExp; fallback: string }[] = [
  { kind: 'shoes', title: '鞋子', usual: /玄關/, fallback: '玄關' },
  { kind: 'books', title: '書', usual: /書房/, fallback: '客廳' },
  { kind: 'bedding', title: '換季的棉被', usual: /儲藏|儲物|更衣/, fallback: '主臥' },
  { kind: 'appliances', title: '小家電', usual: /廚/, fallback: '廚房' },
]

const slack = 0.05

export type CountedCabinet = { cabinet: Cabinet; counted: Counted }

export function countAll(cabinets: Cabinet[]): CountedCabinet[] {
  return cabinets.filter((cabinet) => !isRequested(cabinet)).map((cabinet) => ({ cabinet, counted: countCabinet(cabinet) }))
}

function residentOf(space: string): Resident {
  return residentRooms.find(([, named]) => named.test(space))?.[0] ?? 'adults'
}

function mayHold(holds: CabinetHolds | undefined, kind: StoredKind): boolean {
  return holds === kind || (holds === 'clothes' && (kind === 'hanging' || kind === 'folded'))
}

function amountFor(kind: StoredKind, pieces: number): number {
  return kind === 'shoes' ? pieces : Math.ceil(pieces * cmPerPiece[kind])
}

function rowOf(key: string, title: string, kind: StoredKind, { owned, asked }: Pick<StorageRow, 'owned' | 'asked'>, counted: CountedCabinet[], fallback: string): StorageRow {
  const bySpace = new Map<string, number>()
  for (const { cabinet, counted: { room } } of counted) {
    const amount = room?.[kind] ?? 0
    if (amount > 0) {
      bySpace.set(cabinet.space, (bySpace.get(cabinet.space) ?? 0) + amount)
    }
  }
  const places = [...bySpace].map(([space, amount]) => ({ space, amount })).toSorted((a, b) => b.amount - a.amount)
  const missing = counted.filter(({ cabinet, counted: { room } }) => !room && mayHold(cabinet.holds, kind)).map(({ cabinet }) => cabinet)
  return {
    key, title, kind, owned, asked, need: amountFor(kind, owned), have: places.reduce((sum, { amount }) => sum + amount, 0), places,
    place: places[0]?.space ?? missing[0]?.space ?? fallback, missing,
  }
}

export function storageRows(owned: Belongings, saved: Belongings, people: People, cabinets: Cabinet[], rooms: string[]): StorageRow[] {
  const counted = countAll(cabinets)
  const amountOf = (keys: BelongingKey[]) => ({
    owned: keys.reduce((sum, key) => sum + (owned[key] ?? 0), 0),
    asked: keys.every((key) => saved[key] !== undefined || !owned[key]),
  })
  const spaces = [...new Set([...rooms, ...cabinets.map(({ space }) => space)])]
  const ownRoom = allResidents.filter((resident) => resident === 'adults' || (people[resident] > 0 && spaces.some((space) => residentOf(space) === resident)))
  const clothes = ownRoom.flatMap((resident) => {
    const sharing = resident === 'adults' ? allResidents.filter((other) => other === 'adults' || !ownRoom.includes(other)) : [resident]
    const theirs = counted.filter(({ cabinet }) => sharing.includes(residentOf(cabinet.space)))
    const room = spaces.find((space) => resident !== 'adults' && residentOf(space) === resident) ?? spaces.find((space) => /主臥|更衣|臥/.test(space)) ?? clothesRoom[resident]
    const whose = ownRoom.length > 1 ? `${sharing.filter((other) => people[other] > 0).map((other) => residentNames[other]).join('和')}` : ''
    return (['hanging', 'folded'] as const).map((kind) => {
      return rowOf(`${kind}:${resident}`, `${whose}${clothesTitles[kind]}`, kind, amountOf(sharing.map((other) => clothesKeys[other][kind])), theirs, room)
    })
  })
  const home = homeRows.map(({ kind, title, usual, fallback }) => rowOf(kind, title, kind, amountOf([kind]), counted, spaces.find((space) => usual.test(space)) ?? fallback))
  return [...clothes, ...home].filter(({ owned: pieces }) => pieces > 0)
}

export function isUnknown({ have, missing }: Pick<StorageRow, 'have' | 'missing'>): boolean {
  return have === 0 && missing.length > 0
}

export function shortBy(row: Pick<StorageRow, 'need' | 'have' | 'missing'>): number {
  const { need, have } = row
  return !isUnknown(row) && need - have > need * slack ? need - have : 0
}

const units: Record<StoredKind, string> = { hanging: '件', folded: '件', shoes: '雙', books: '本', bedding: '床', appliances: '台' }

export function unitsOf(kind: StoredKind): string {
  return units[kind]
}

export function piecesText(kind: StoredKind, amount: number): string {
  return `${Math.max(1, roughly(piecesIn(kind, amount)))} ${units[kind]}`
}

export function amountText(kind: StoredKind, amount: number): string {
  if (kind === 'shoes') {
    return `${amount} 雙`
  }
  return `${(amount / 100).toFixed(1)} 公尺${kind === 'hanging' ? '吊桿' : '層板'}`
}

export function verdictOf(row: StorageRow, listed: boolean): string {
  const short = shortBy(row)
  if (!listed) {
    return `要留 ${amountText(row.kind, row.need)}`
  }
  if (isUnknown(row)) {
    return '櫃子還沒算'
  }
  if (short === 0) {
    return '夠放'
  }
  return row.have === 0 ? `還沒有位置，要 ${amountText(row.kind, row.need)}` : `少 ${amountText(row.kind, short)}`
}

export function storageNeed(row: StorageRow): NeedInput {
  const owned = row.asked ? `家裡約 ${row.owned} ${units[row.kind]}` : ''
  const room = row.kind === 'shoes' && row.asked ? '' : `約 ${amountText(row.kind, row.need)}`
  const facts = (row.have === 0 ? [owned, room] : [owned]).filter(Boolean).join('，')
  const text = `${row.title}${row.have === 0 ? '要有收納的位置' : `的收納還少約 ${piecesText(row.kind, shortBy(row))}`}${facts && `（${facts}）`}`
  return { space: row.place, text, priority: 'want', sourceKey: `storage:${row.key}` }
}

export function needOf(row: StorageRow, needs: Need[]): Need | undefined {
  return needs.find(({ sourceKey }) => sourceKey === `storage:${row.key}`)
}

export function totalsText(cabinets: Cabinet[]): string {
  const total: CabinetRoom = {}
  for (const { counted: { room } } of countAll(cabinets)) {
    for (const [kind, amount] of Object.entries(room ?? {}) as [keyof CabinetRoom, number][]) {
      total[kind] = (total[kind] ?? 0) + amount
    }
  }
  const { hanging = 0, shoes = 0, ...shelves } = total
  const shelf = Object.values(shelves).reduce((sum, amount) => sum + amount, 0)
  return [
    hanging > 0 && `吊桿約 ${(hanging / 100).toFixed(1)} 公尺`,
    shelf > 0 && `層板約 ${(shelf / 100).toFixed(1)} 公尺`,
    shoes > 0 && `鞋約 ${shoes} 雙`,
  ].filter(Boolean).join('、')
}

export const howCounted: string[] = [
  `到頂的櫃子當作 ${ceilingCm} 公分高；寬度扣掉 5% 的側板，高度扣掉 10 公分踢腳（吊櫃不扣）。`,
  '衣服：高 200 公分以上算上下兩根吊桿，90 公分以上算一根。一件抓 4 公分（襯衫約 3、外套約 5）。摺的每 35 公分一層，一件也抓 4 公分。',
  '鞋子：一雙寬 21 公分、每 20 公分一層。',
  '書：一本厚 2.5 公分、每 33 公分一層。',
  '棉被：每 45 公分一層，一床佔 25 公分（兩床疊起來）。衣櫃做到 240 公分以上，最上面算一層放棉被。',
  '小家電：一台寬 50 公分、每 45 公分一層，只算到 180 公分高。',
  '抽屜當作層板；中間留平台、拉籃或轉角的櫃子會比這裡算的少。',
]
