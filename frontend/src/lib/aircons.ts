import type { AirconAdditionInput, AirconInput } from '../api/types.ts'
import { isRequestedAircon, kilowatts } from './airconUnits.ts'
import { foldText, listChanges, wholeHome } from './clientList.ts'
import type { MessageCase } from './myWords.ts'
import { type OpenRow, openRowsOf, wholeSpec } from './openRows.ts'
import { toCaseClient } from './myWords.ts'
import type { Spec } from './sharedSpecs.ts'

export const maxAirconKind = 20
export const maxAirconPlace = 40
export const maxAirconText = 60
export const maxAirconNote = 100
export const maxAirconQuantity = 20

const windowKind = '窗型'
export const airconKinds = ['壁掛式', '吊隱式', '嵌入式', '落地式', windowKind]
export const airconDrains = ['自然排水', '排水器抽水']
export const airconPowers = ['220V 專用迴路', '110V 專用迴路', '跟別台共用室外機']

export const blankAirconRequest: AirconAdditionInput = { space: wholeHome, place: '' }

type Titled = Pick<AirconInput, 'space' | 'kind' | 'place'>
type Counted = Pick<AirconInput, 'kind' | 'quantity'>
type Decided = Pick<AirconInput, 'kind' | 'place' | 'coolingW' | 'outdoor' | 'drain' | 'power'>

export function isWindowUnit(kind: string): boolean {
  return kind === windowKind
}

export function airconMissing({ kind, place, coolingW, outdoor, drain, power }: Decided): string[] {
  if (isRequestedAircon({ kind })) {
    return [wholeSpec]
  }
  const split = !isWindowUnit(kind)
  return [coolingW === null && '大小', !place && '室內機位置', split && !outdoor && '室外機位置', split && !drain && '排水', !power && '電源'].filter((name) => name !== false)
}

export function linesMissing(aircon: Decided): boolean {
  return airconMissing(aircon).some((part) => part !== '大小' && part !== '室內機位置')
}

export function airconUnfinished(aircon: Decided): boolean {
  return airconMissing(aircon).length > 0
}

export function openAircons(aircons: AirconInput[]): OpenRow[] {
  return openRowsOf(aircons, airconTitle, airconMissing)
}

export function airconPending(aircon: Decided & { checking?: boolean }): boolean {
  return Boolean(aircon.checking) || airconUnfinished(aircon)
}

export function blankAircon(space: string, listed: AirconInput[] = []): AirconInput {
  const planned = listed.filter((aircon) => !isRequestedAircon(aircon))
  const last = planned.at(-1)
  return {
    space,
    kind: last?.kind ?? airconKinds[0],
    place: '',
    quantity: 1,
    coolingW: null,
    outdoor: last?.outdoor ?? '',
    drain: last?.drain ?? '',
    power: airconPowers[0],
    alsoCools: '',
    westSun: planned.some((aircon) => aircon.westSun && foldText(aircon.space) === foldText(space)),
    topFloor: last?.topFloor ?? false,
    note: '',
  }
}

export function withAirconKind(aircon: AirconInput, kind: string): AirconInput {
  return { ...aircon, kind, ...(isWindowUnit(kind) ? { outdoor: '', drain: '' } : {}) }
}

export function movedAircon(aircon: AirconInput, space: string, listed: AirconInput[]): AirconInput {
  const untouched = aircon.westSun === blankAircon(aircon.space, listed).westSun
  return { ...aircon, space, alsoCools: '', westSun: untouched ? blankAircon(space, listed).westSun : aircon.westSun }
}

export function airconInputOf({ space, kind, place, quantity, coolingW, outdoor, drain, power, alsoCools, westSun, topFloor, note }: AirconInput): AirconInput {
  return { space, kind, place, quantity, coolingW, outdoor, drain, power, alsoCools, westSun, topFloor, note }
}

export function airconTitle({ space, kind, place }: Titled): string {
  return `${space}：${kind}${place ? `（${place}）` : ''}`
}

export function airconRequestTitle({ space, place }: AirconAdditionInput): string {
  return `${space}：${place}`
}

export function airconNameText({ kind, quantity }: Counted): string {
  return quantity > 1 ? `${kind} ×${quantity}` : kind
}

export function coolingText(coolingW: number | null): string {
  return coolingW === null ? '大小未定' : kilowatts(coolingW)
}

export function airconLinesText({ kind, outdoor, drain, power }: Decided): string {
  const split = isWindowUnit(kind) ? [] : [outdoor ? `室外機在${outdoor}` : '室外機位置未定', drain || '排水未定']
  return [...split, power || '電源未定'].join('・')
}

export function airconHeatText({ alsoCools, westSun, topFloor }: Pick<AirconInput, 'alsoCools' | 'westSun' | 'topFloor'>): string {
  return [westSun && '西曬', topFloor && '頂樓', alsoCools && `一起吹${alsoCools}`].filter(Boolean).join('、')
}

export function airconSpecText(aircon: AirconInput): string {
  return [airconNameText(aircon), aircon.place, coolingText(aircon.coolingW), airconLinesText(aircon)].filter(Boolean).join('・')
}

export function airconDetails(aircon: AirconInput): Spec[] {
  return [
    { label: '條件', text: airconHeatText(aircon) },
    { label: '備註', text: aircon.note },
  ].filter(({ text }) => text)
}

function airconKey({ space, kind, place }: Titled): string {
  return [space.trim() || wholeHome, kind, place].map(foldText).join('\n')
}

export function airconListed(listed: Titled[], input: Titled): boolean {
  return listed.some((aircon) => airconKey(aircon) === airconKey(input))
}

export function airconsNotListed(listed: AirconInput[], inputs: AirconInput[]): AirconInput[] {
  return inputs.filter((input) => !airconListed(listed, input))
}

export function airconRequestListed(listed: Pick<AirconInput, 'space' | 'place'>[], { space, place }: AirconAdditionInput): boolean {
  return listed.some((line) => foldText(line.space) === foldText(space.trim() || wholeHome) && foldText(line.place) === foldText(place))
}

export function airconCount(aircons: Counted[]): number {
  return aircons.filter((aircon) => !isRequestedAircon(aircon)).reduce((sum, { quantity }) => sum + quantity, 0)
}

export function airconAmountText(aircons: Counted[]): string {
  const count = airconCount(aircons)
  return count > 0 ? `${count} 台` : ''
}

export function airconsTotalText(aircons: Counted[]): string {
  const count = airconCount(aircons)
  const kinds = [...new Set(aircons.filter((aircon) => !isRequestedAircon(aircon)).map(({ kind }) => kind))]
  return count > 0 ? `共 ${count} 台：${kinds.map((kind) => `${kind} ${airconCount(aircons.filter((aircon) => aircon.kind === kind))}`).join('、')}` : ''
}

function changed(label: string, before: string, after: string): string {
  if (before === after) {
    return ''
  }
  return after ? `${label}${before ? ` ${before} 改成 ${after}` : `填了 ${after}`}` : `${label}拿掉了`
}

function lineChanges(before: AirconInput, after: AirconInput): string[] {
  const changes = [
    before.space !== after.space && `移到${after.space}`,
    before.kind !== after.kind && `改成${after.kind}`,
    before.quantity !== after.quantity && `數量 ${before.quantity} 改成 ${after.quantity}`,
    before.coolingW !== after.coolingW && `大小 ${coolingText(before.coolingW)} 改成 ${coolingText(after.coolingW)}`,
    changed('室內機位置', before.place, after.place),
    changed('室外機位置', before.outdoor, after.outdoor),
    changed('排水', before.drain, after.drain),
    changed('電源', before.power, after.power),
    changed('條件', airconHeatText(before), airconHeatText(after)),
    before.note !== after.note && (after.note ? `備註改成「${after.note}」` : '備註拿掉了'),
  ].filter(Boolean)
  return changes.length > 0 ? [`「${airconTitle(before)}」${changes.join('，')}`] : []
}

export function airconChanges<L extends AirconInput & { id: number }>(before: L[], after: L[]): string[] {
  return listChanges(before, after, (line) => (isRequestedAircon(line) ? airconTitle(line) : `${airconTitle(line)} ×${line.quantity}`), lineChanges)
}

export function airconsMessage(caseData: MessageCase, again: boolean): string {
  const what = again
    ? '的冷氣配置表有更新，改了哪裡都標在最上面，麻煩點連結再看一次並按確認：'
    : '每台冷氣裝在哪裡、多大、室外機放哪裡都排好了。麻煩點連結看看，尤其是會不會直吹到床或沙發，想改可以直接寫，沒問題請按確認，冷氣師傅和水電會照這張表配管、拉電：'
  return toCaseClient(caseData, `「${caseData.name}」${what}`)
}
