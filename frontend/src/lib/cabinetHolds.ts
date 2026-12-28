import type { CabinetHolds, CabinetInput } from '../api/types.ts'

export type StoredKind = Exclude<CabinetHolds, 'clothes' | 'other'>

export const holdsOptions: { key: CabinetHolds; label: string }[] = [
  { key: 'clothes', label: '衣服掛一半' },
  { key: 'hanging', label: '衣服全掛' },
  { key: 'folded', label: '衣服全摺' },
  { key: 'shoes', label: '鞋子' },
  { key: 'books', label: '書' },
  { key: 'bedding', label: '棉被' },
  { key: 'appliances', label: '小家電' },
  { key: 'other', label: '其他' },
]

export const cmPerPiece: Record<Exclude<StoredKind, 'shoes'>, number> = { hanging: 4, folded: 4, books: 2.5, bedding: 25, appliances: 50 }
export const cmPerPair = 21
export const ceilingCm = 240

const usableWidth = 0.95
const baseCm = 10
const railFrom = 90
const twoRailsFrom = 200
const quiltTopFrom = 240
const applianceReach = 180

const layerCm = { folded: 35, shoes: 20, books: 33, bedding: 45, appliances: 45, other: 35 } as const

const shallowest: Record<CabinetHolds, number> = { clothes: 50, hanging: 50, folded: 35, shoes: 28, books: 20, bedding: 45, appliances: 40, other: 1 }

export type CabinetRoom = Partial<Record<StoredKind | 'other', number>>

const thingNames: Record<CabinetHolds, string> = { clothes: '衣服', hanging: '衣服', folded: '衣服', shoes: '鞋子', books: '書', bedding: '棉被', appliances: '小家電', other: '東西' }

type Sized = Pick<CabinetInput, 'widthCm' | 'depthCm' | 'heightCm' | 'toCeiling' | 'form' | 'holds'>

export type Counted = { room: CabinetRoom; problem: '' } | { room: null; problem: 'holds' | 'size' | 'shallow' | 'low' }

const namedUses: [RegExp, CabinetHolds][] = [
  [/鞋/, 'shoes'],
  [/洗衣|曬衣|衣物籃|髒衣/, 'other'],
  [/衣|吊掛/, 'clothes'],
  [/書桌/, 'other'],
  [/書/, 'books'],
  [/棉被|寢具|被櫃/, 'bedding'],
  [/電器|家電/, 'appliances'],
  [/電視|浴櫃|鏡櫃|床頭|化妝|梳妝|餐櫃|上櫃|下櫃|中島|水槽|流理/, 'other'],
]

export function holdsByName(name: string): CabinetHolds | undefined {
  return namedUses.find(([named]) => named.test(name))?.[1]
}

export function holdsLabel(holds: CabinetHolds): string {
  return holdsOptions.find(({ key }) => key === holds)?.label ?? ''
}

function layersIn(height: number, layer: number): number {
  return Math.max(0, Math.floor(height / layer))
}

function roomFor(holds: CabinetHolds, width: number, height: number, base: number): CabinetRoom {
  const inside = Math.floor(width * usableWidth)
  const top: CabinetRoom = height >= quiltTopFrom ? { bedding: inside } : {}
  const clothesHeight = Math.min(height, twoRailsFrom)
  const rails = clothesHeight >= twoRailsFrom ? 2 : clothesHeight >= railFrom ? 1 : 0
  const shelves = layersIn(clothesHeight - base, layerCm.folded)
  switch (holds) {
    case 'hanging':
      return { hanging: inside * rails, ...top }
    case 'folded':
      return { folded: inside * shelves, ...top }
    case 'clothes': {
      const half = Math.floor(inside / 2)
      return { hanging: half * rails, folded: half * shelves, ...top }
    }
    case 'shoes':
      return { shoes: Math.floor(inside / cmPerPair) * layersIn(height - base, layerCm.shoes) }
    case 'appliances':
      return { appliances: inside * layersIn(Math.min(height, applianceReach) - base, layerCm.appliances) }
    default:
      return { [holds]: inside * layersIn(height - base, layerCm[holds]) }
  }
}

export function countCabinet({ widthCm, depthCm, heightCm, toCeiling, form, holds }: Sized): Counted {
  if (!holds) {
    return { room: null, problem: 'holds' }
  }
  const height = toCeiling ? ceilingCm : heightCm
  if (widthCm === null || depthCm === null || height === null) {
    return { room: null, problem: 'size' }
  }
  if (depthCm < shallowest[holds]) {
    return { room: null, problem: 'shallow' }
  }
  const room = roomFor(holds, widthCm, height, form === '吊櫃' ? 0 : baseCm)
  return Object.values(room).every((amount) => amount > 0) ? { room, problem: '' } : { room: null, problem: 'low' }
}

export function problemText({ depthCm, holds }: Pick<CabinetInput, 'depthCm' | 'holds'>, problem: Counted['problem']): string {
  switch (problem) {
    case 'holds':
      return '還沒選主要放什麼'
    case 'size':
      return '寬、深或高還沒填'
    case 'shallow':
      return `深 ${depthCm} cm 太淺，${thingNames[holds ?? 'other']}放不進去，要 ${shallowest[holds ?? 'other']} cm 以上`
    case 'low':
      return '寬或高不夠放一層'
    default:
      return ''
  }
}

export function piecesIn(kind: StoredKind, amount: number): number {
  return kind === 'shoes' ? amount : Math.floor(amount / cmPerPiece[kind])
}

export function roughly(count: number): number {
  const step = count < 20 ? 1 : count < 100 ? 5 : 10
  return Math.floor(count / step) * step
}

const pieceWords: [StoredKind, (count: number) => string][] = [
  ['hanging', (count) => `${count} 件吊掛的衣服`],
  ['folded', (count) => `${count} 件摺好的衣服`],
  ['shoes', (count) => `${count} 雙鞋`],
  ['books', (count) => `${count} 本書`],
  ['appliances', (count) => `${count} 台小家電`],
  ['bedding', (count) => `${count} 床棉被`],
]

export function fitsText(cabinet: Sized): string {
  const { room } = countCabinet(cabinet)
  if (!room) {
    return ''
  }
  const words = pieceWords.map(([kind, say]) => [roughly(piecesIn(kind, room[kind] ?? 0)), say] as const).filter(([count]) => count > 0).map(([count, say]) => say(count))
  return words.length > 0 ? `約 ${words.join('、')}` : ''
}
