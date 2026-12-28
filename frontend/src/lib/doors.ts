import type { DoorAdditionInput, DoorInput, Doorway, Measurement } from '../api/types.ts'
import { foldText, listChanges, wholeHome } from './clientList.ts'
import type { MessageCase } from './myWords.ts'
import { type OpenRow, openRowsOf, wholeSpec } from './openRows.ts'
import { toCaseClient } from './myWords.ts'
import type { Spec } from './sharedSpecs.ts'
import type { SizeRule } from './sizeCheck.ts'

export const maxDoorKind = 20
export const maxDoorPlace = 40
export const maxDoorText = 60
export const maxDoorNote = 100
export const maxDoorQuantity = 20
export const requestedDoor = '業主想加'
export const doorSizeRules = {
  width: { label: '門洞寬', usual: [60, 300], allowed: [30, 600], whole: true },
  height: { label: '門洞高', usual: [180, 300], allowed: [30, 600], whole: true },
} satisfies Record<string, SizeRule>

const slideWays = ['往左開', '往右開', '往兩邊開']
const foldWays = ['往左收', '往右收', '往兩邊收']

export const doorOpenings: { opening: string; swings: string[] }[] = [
  { opening: '單開', swings: ['往內推，鉸鏈在左', '往內推，鉸鏈在右', '往外拉，鉸鏈在左', '往外拉，鉸鏈在右'] },
  { opening: '雙開', swings: ['往內推', '往外拉'] },
  { opening: '推拉', swings: slideWays },
  { opening: '摺疊', swings: foldWays },
]

export const doorKinds: { kind: string; opening: string }[] = [
  { kind: '房間門', opening: '單開' },
  { kind: '浴室門', opening: '單開' },
  { kind: '推拉門', opening: '推拉' },
  { kind: '隱藏門', opening: '單開' },
  { kind: '穀倉門', opening: '推拉' },
  { kind: '摺疊門', opening: '摺疊' },
]

export const commonFinishes = ['木紋美耐板', '白色噴漆', '實木貼皮', '塑鋼', '玻璃']
export const commonLocks = ['水平鎖', '喇叭鎖', '浴廁鎖', '不裝鎖']
export const commonStoppers = ['地上門止', '牆上門止', '磁吸門止', '緩衝軌道', '不裝門止']
export const swingHint = '左右、內外都是站在門外、面向門看。'

export const blankDoorRequest: DoorAdditionInput = { space: wholeHome, place: '' }

type Sized = Pick<DoorInput, 'widthCm' | 'heightCm'>
type Hung = Pick<DoorInput, 'opening' | 'swing'>
type Titled = Pick<DoorInput, 'space' | 'kind' | 'place'>
type Usual = Pick<DoorInput, 'opening' | 'finish' | 'lock' | 'stopper'>

export function isRequestedDoor({ kind }: Pick<DoorInput, 'kind'>): boolean {
  return kind === requestedDoor
}

export function doorSizeMissing({ widthCm, heightCm }: Sized): boolean {
  return widthCm === null || heightCm === null
}

export function swingMissing({ opening, swing }: Hung): boolean {
  return !opening || !swing
}

export function doorUnfinished(door: Pick<DoorInput, 'kind'> & Sized & Hung): boolean {
  return isRequestedDoor(door) || doorSizeMissing(door) || swingMissing(door)
}

export function doorMissing(door: Pick<DoorInput, 'kind' | 'finish' | 'lock'> & Sized & Hung): string[] {
  if (isRequestedDoor(door)) {
    return [wholeSpec]
  }
  return [doorSizeMissing(door) && '尺寸', swingMissing(door) && '開向', !door.finish && '材質', !door.lock && '鎖'].filter((part) => part !== false)
}

export function fittingsMissing(door: DoorInput): string {
  const parts = doorMissing(door).filter((part) => part === '材質' || part === '鎖')
  return parts.length > 0 ? `${parts.join('、')}未定` : ''
}

export function openDoors(doors: DoorInput[]): OpenRow[] {
  return openRowsOf(doors, doorTitle, doorMissing)
}

export function doorPending(door: Pick<DoorInput, 'kind'> & Sized & Hung & { checking?: boolean }): boolean {
  return Boolean(door.checking) || doorUnfinished(door)
}

export function swingsOf(opening: string): string[] {
  return doorOpenings.find((known) => known.opening === opening)?.swings ?? []
}

function usualFor(kind: string, listed: DoorInput[]): Usual {
  const last = listed.findLast((door) => door.kind === kind)
  return last
    ? { opening: last.opening, finish: last.finish, lock: last.lock, stopper: last.stopper }
    : { opening: doorKinds.find((known) => known.kind === kind)?.opening ?? '', finish: '', lock: '', stopper: '' }
}

export function usualKind(space: string): string {
  if (/浴|廁|洗手間/.test(space)) {
    return '浴室門'
  }
  return /廚/.test(space) ? '推拉門' : '房間門'
}

export function blankDoor(space: string, kind = usualKind(space), listed: DoorInput[] = []): DoorInput {
  return { space, kind, place: '', quantity: 1, widthCm: null, heightCm: null, swing: '', note: '', ...usualFor(kind, listed) }
}

export function withOpening(door: DoorInput, opening: string): DoorInput {
  return { ...door, opening, swing: swingsOf(opening).includes(door.swing) ? door.swing : '' }
}

export function withDoorKind(door: DoorInput, kind: string, listed: DoorInput[] = []): DoorInput {
  const before = usualFor(door.kind, listed)
  const usual = usualFor(kind, listed)
  const kept = (key: 'finish' | 'lock' | 'stopper') => (door[key] === before[key] ? usual[key] : door[key])
  return withOpening({ ...door, kind, finish: kept('finish'), lock: kept('lock'), stopper: kept('stopper') }, door.opening === before.opening || !door.opening ? usual.opening : door.opening)
}

export function doorInputOf({ space, kind, place, quantity, widthCm, heightCm, opening, swing, finish, lock, stopper, note }: DoorInput): DoorInput {
  return { space, kind, place, quantity, widthCm, heightCm, opening, swing, finish, lock, stopper, note }
}

export function doorTitle({ space, kind, place }: Titled): string {
  return `${space}：${kind}${place ? `（${place}）` : ''}`
}

export function doorRequestTitle({ space, place }: DoorAdditionInput): string {
  return `${space}：${place}`
}

export function doorSizeText({ widthCm, heightCm }: Sized): string {
  if (widthCm === null && heightCm === null) {
    return '尺寸未定'
  }
  return `${widthCm === null ? '寬未定' : `寬 ${widthCm}`} × ${heightCm === null ? '高未定' : `高 ${heightCm}`} cm`
}

export function swingText({ opening, swing }: Hung): string {
  if (!opening) {
    return '開法未定'
  }
  return `${opening}，${swing || '開向未定'}`
}

export function doorNameText({ kind, quantity }: Pick<DoorInput, 'kind' | 'quantity'>): string {
  return quantity > 1 ? `${kind} ×${quantity}` : kind
}

export function doorSpecText(door: DoorInput): string {
  return [doorNameText(door), door.place, doorSizeText(door), swingText(door)].filter(Boolean).join('・')
}

export function doorDetails({ finish, lock, stopper, note }: Pick<DoorInput, 'finish' | 'lock' | 'stopper' | 'note'>): Spec[] {
  return [
    { label: '材質', text: finish },
    { label: '鎖', text: lock },
    { label: '門止', text: stopper },
    { label: '備註', text: note },
  ].filter(({ text }) => text)
}

function placeKey({ space, kind, place }: Titled): string {
  return [space.trim() || wholeHome, kind, place].map(foldText).join('\n')
}

function doorKey(door: DoorInput): string {
  return [placeKey(door), door.widthCm, door.heightCm, foldText(door.opening), foldText(door.swing)].join('\n')
}

export function doorListed(listed: DoorInput[], input: DoorInput): boolean {
  return listed.some((door) => doorKey(door) === doorKey(input))
}

export function doorsNotListed(listed: DoorInput[], inputs: DoorInput[]): DoorInput[] {
  return inputs.filter((input) => !listed.some((door) => doorKey(door) === doorKey(input) || (input.place !== '' && placeKey(door) === placeKey(input))))
}

export function doorRequestListed(listed: Pick<DoorInput, 'space' | 'place'>[], { space, place }: DoorAdditionInput): boolean {
  return listed.some((line) => foldText(line.space) === foldText(space.trim() || wholeHome) && foldText(line.place) === foldText(place))
}

export function doorCount(doors: Pick<DoorInput, 'kind' | 'quantity'>[]): number {
  return doors.filter((door) => !isRequestedDoor(door)).reduce((sum, { quantity }) => sum + quantity, 0)
}

export function doorAmountText(doors: Pick<DoorInput, 'kind' | 'quantity'>[]): string {
  const count = doorCount(doors)
  return count > 0 ? `${count} 樘` : ''
}

function kindOrder(kind: string): number {
  const index = doorKinds.findIndex((known) => known.kind === kind)
  return index < 0 ? doorKinds.length : index
}

export function doorsTotalText(doors: Pick<DoorInput, 'kind' | 'quantity'>[]): string {
  const count = doorCount(doors)
  const kinds = [...new Set(doors.filter((door) => !isRequestedDoor(door)).map(({ kind }) => kind))].sort((a, b) => kindOrder(a) - kindOrder(b))
  return count > 0 ? `共 ${count} 樘：${kinds.map((kind) => `${kind} ${doorCount(doors.filter((door) => door.kind === kind))}`).join('、')}` : ''
}

export function doorwaysIn(rooms: Pick<Measurement, 'name' | 'openings'>[]): Doorway[] {
  return rooms.flatMap(({ name, openings = [] }) => openings.filter(({ kind }) => kind === 'door').map(({ widthCm, heightCm, count }) => ({ space: name, widthCm, heightCm, count })))
}

export function doorwaysOf(doorways: Doorway[], space: string): Doorway[] {
  return doorways.filter((doorway) => foldText(doorway.space) === foldText(space))
}

function usable(cm: number): number | null {
  const [least, most] = doorSizeRules.width.allowed
  return cm >= least && cm <= most ? cm : null
}

export function fullyMeasured({ widthCm, heightCm }: Doorway): boolean {
  return usable(widthCm) !== null && usable(heightCm) !== null
}

function sameSize(doorway: Doorway, { widthCm, heightCm }: Sized): boolean {
  return doorway.widthCm === widthCm && doorway.heightCm === heightCm
}

export function measuredSize(doorways: Doorway[], space: string, listed: DoorInput[]): Sized {
  const own = doorwaysOf(doorways, space)
  const used = (doorway: Doorway) => doorCount(listed.filter((door) => foldText(door.space) === foldText(space) && sameSize(doorway, door)))
  const free = own.find((doorway) => used(doorway) < doorway.count) ?? own[0]
  return { widthCm: usable(free?.widthCm ?? 0), heightCm: usable(free?.heightCm ?? 0) }
}

export function doorwayText({ widthCm, heightCm }: Pick<Doorway, 'widthCm' | 'heightCm'>): string {
  return `${widthCm} × ${heightCm}`
}

export function doorwayGap(space: string, doors: DoorInput[], doorways: Doorway[]): string {
  const own = doorwaysOf(doorways, space).filter(fullyMeasured)
  const off = own.length > 0 ? doors.filter((door) => door.space === space && !isRequestedDoor(door) && !doorSizeMissing(door) && !own.some((doorway) => sameSize(doorway, door))) : []
  return off.length > 0 ? `丈量的門洞是 ${own.map(doorwayText).join('、')} cm，和這裡寫的 ${off.map(({ widthCm, heightCm }) => `${widthCm} × ${heightCm}`).join('、')} 不一樣` : ''
}

export function movedTo(door: DoorInput, space: string, doorways: Doorway[], listed: DoorInput[]): DoorInput {
  const before = measuredSize(doorways, door.space, listed)
  const untouched = doorSizeText(door) === doorSizeText({ widthCm: null, heightCm: null }) || (door.widthCm === before.widthCm && door.heightCm === before.heightCm)
  const moved = { ...door, space, ...(untouched ? measuredSize(doorways, space, listed) : {}) }
  return door.kind === usualKind(door.space) ? withDoorKind(moved, usualKind(space), listed) : moved
}

const notInterior = /玄關|陽台|陽臺|露台|大門/

export function doorsFromDoorways(doorways: Doorway[], listed: DoorInput[]): DoorInput[] {
  const free = doorways.filter(({ space }) => !notInterior.test(space) && !listed.some((door) => foldText(door.space) === foldText(space)))
  return free.map(({ space, widthCm, heightCm, count }) => ({ ...blankDoor(space, usualKind(space), listed), widthCm: usable(widthCm), heightCm: usable(heightCm), quantity: Math.min(count, maxDoorQuantity) }))
}

function changed(label: string, before: string, after: string): string {
  if (before === after) {
    return ''
  }
  return after ? `${label}${before ? ` ${before} 改成 ${after}` : `填了 ${after}`}` : `${label}拿掉了`
}

function lineChanges(before: DoorInput, after: DoorInput): string[] {
  const changes = [
    before.space !== after.space && `移到${after.space}`,
    before.kind !== after.kind && `改成${after.kind}`,
    before.quantity !== after.quantity && `數量 ${before.quantity} 改成 ${after.quantity}`,
    doorSizeText(before) !== doorSizeText(after) && `門洞 ${doorSizeText(before)} 改成 ${doorSizeText(after)}`,
    swingText(before) !== swingText(after) && `開法「${swingText(before)}」改成「${swingText(after)}」`,
    changed('位置', before.place, after.place),
    changed('材質', before.finish, after.finish),
    changed('鎖', before.lock, after.lock),
    changed('門止', before.stopper, after.stopper),
    before.note !== after.note && (after.note ? `備註改成「${after.note}」` : '備註拿掉了'),
  ].filter(Boolean)
  return changes.length > 0 ? [`「${doorTitle(before)}」${changes.join('，')}`] : []
}

export function doorChanges<L extends DoorInput & { id: number }>(before: L[], after: L[]): string[] {
  return listChanges(before, after, (line) => (isRequestedDoor(line) ? doorTitle(line) : `${doorTitle(line)} ×${line.quantity}`), lineChanges)
}

export function doorsMessage(caseData: MessageCase, again: boolean): string {
  const what = again
    ? '的室內門表有更新，改了哪裡都標在最上面，麻煩點連結再看一次並按確認：'
    : '每一樘門的大小、往哪邊開、材質和鎖都排好了。麻煩點連結看看，尤其是開的方向，想改可以直接寫，沒問題請按確認，木工和門廠會照這張表做：'
  return toCaseClient(caseData, `「${caseData.name}」${what}`)
}
