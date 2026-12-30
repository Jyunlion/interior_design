import type { LightAdditionInput, LightInput } from '../api/types.ts'
import { foldText, listChanges, wholeHome } from './clientList.ts'
import type { Spec } from './sharedSpecs.ts'
import type { SizeRule } from './sizeCheck.ts'
import type { MessageCase } from './myWords.ts'
import { type OpenRow, openRowsOf, wholeSpec } from './openRows.ts'
import { toCaseClient } from './myWords.ts'

export const maxLightKind = 20
export const maxLightPurpose = 40
export const maxLightModel = 60
export const maxLightHole = 20
export const maxLightNote = 100
export const maxLightQuantity = 99
export const maxLightWatts = 500
export const lightLengthRule: SizeRule = { label: '燈條長度', usual: [20, 3000], allowed: [1, 5000], whole: true }
export const requestedLight = '業主想加'
export const stripKind = '燈條'
export const commonKelvins = [2700, 3000, 3500, 4000, 5000, 6500]
export const usualKelvin = 3000

export const lightKinds: { kind: string; watts: number; common: number[] }[] = [
  { kind: '嵌燈', watts: 9, common: [7, 9, 12, 15] },
  { kind: stripKind, watts: 10, common: [5, 8, 10, 14] },
  { kind: '軌道燈', watts: 10, common: [7, 10, 12, 15] },
  { kind: '吊燈', watts: 8, common: [5, 8, 12, 20] },
  { kind: '吸頂燈', watts: 30, common: [16, 24, 30, 50] },
  { kind: '壁燈', watts: 7, common: [5, 7, 10] },
]

export const blankLightRequest: LightAdditionInput = { space: wholeHome, purpose: '' }

const stripPattern = /燈條|燈帶|線燈|間接光/
const pluggedInPattern = /落地燈|檯燈|桌燈|立燈/

export type TotalledLight = Pick<LightInput, 'kind' | 'quantity' | 'lengthCm'>

export function isStripKind(kind: string): boolean {
  return stripPattern.test(kind)
}

export function isStripLight({ kind, lengthCm }: Pick<LightInput, 'kind' | 'lengthCm'>): boolean {
  return lengthCm !== null || isStripKind(kind)
}

export function isPluggedIn(kind: string): boolean {
  return pluggedInPattern.test(kind)
}

export function isRequestedLight({ kind }: Pick<LightInput, 'kind'>): boolean {
  return kind === requestedLight
}

export function lengthMissing(light: Pick<LightInput, 'kind' | 'lengthCm'>): boolean {
  return isStripKind(light.kind) && light.lengthCm === null
}

export function lightPending(light: Pick<LightInput, 'kind' | 'lengthCm'> & { checking?: boolean }): boolean {
  return Boolean(light.checking) || isRequestedLight(light) || lengthMissing(light)
}

export function lightMissing(light: Pick<LightInput, 'kind' | 'lengthCm' | 'watts' | 'kelvin'>): string[] {
  if (isRequestedLight(light)) {
    return [wholeSpec]
  }
  return [lengthMissing(light) && '長度', light.watts === null && '瓦數', light.kelvin === null && '色溫'].filter((part) => part !== false)
}

export function openLights(lights: LightInput[]): OpenRow[] {
  return openRowsOf(lights, lightTitle, lightMissing)
}

export function usualWatts(kind: string): number | null {
  return lightKinds.find((known) => known.kind === kind)?.watts ?? null
}

export function commonWatts(kind: string): number[] {
  return lightKinds.find((known) => known.kind === kind)?.common ?? [5, 10, 20]
}

export function blankLight(space: string, kelvin: number | null = usualKelvin): LightInput {
  return { space, kind: '嵌燈', quantity: 1, lengthCm: null, watts: usualWatts('嵌燈'), kelvin, purpose: '', model: '', hole: '', note: '' }
}

export function withKind(light: LightInput, kind: string): LightInput {
  const untouched = light.watts === usualWatts(light.kind)
  const strip = isStripKind(kind)
  return { ...light, kind, quantity: strip ? 1 : light.quantity, lengthCm: strip ? light.lengthCm : null, watts: untouched ? usualWatts(kind) : light.watts }
}

export function lightInputOf({ space, kind, quantity, lengthCm, watts, kelvin, purpose, model, hole, note }: LightInput): LightInput {
  return { space, kind, quantity, lengthCm, watts, kelvin, purpose, model, hole, note }
}

export function lightTitle({ space, kind, purpose }: Pick<LightInput, 'space' | 'kind' | 'purpose'>): string {
  return `${space}：${kind}${purpose ? `（${purpose}）` : ''}`
}

export function lightRequestTitle({ space, purpose }: LightAdditionInput): string {
  return `${space}：${purpose}`
}

export function amountText(light: TotalledLight): string {
  if (lengthMissing(light)) {
    return '長度未定'
  }
  return light.lengthCm === null ? `×${light.quantity}` : `${light.lengthCm} cm`
}

export function wattsText({ watts, ...light }: Pick<LightInput, 'kind' | 'lengthCm' | 'watts'>): string {
  if (watts === null) {
    return ''
  }
  return isStripLight(light) ? `每公尺 ${watts}W` : `${watts}W`
}

export function kelvinText(kelvin: number | null): string {
  return kelvin === null ? '' : `${kelvin}K`
}

export function kelvinTone(kelvin: number | null): string {
  if (kelvin === null) {
    return ''
  }
  return kelvin < 3500 ? '黃光' : kelvin < 5000 ? '自然光' : '白光'
}

export function powerText(light: Pick<LightInput, 'kind' | 'lengthCm' | 'watts' | 'kelvin'>): string {
  return [wattsText(light), kelvinText(light.kelvin)].filter(Boolean).join('・')
}

export function lightSpecText(light: LightInput): string {
  return [`${light.kind} ${amountText(light)}`, powerText(light), light.purpose].filter(Boolean).join('・')
}

export function lightDetails({ model, hole, note }: Pick<LightInput, 'model' | 'hole' | 'note'>): Spec[] {
  return [
    { label: '型號', text: model },
    { label: '開孔', text: hole },
    { label: '備註', text: note },
  ].filter(({ text }) => text)
}

function placeKey({ space, kind, purpose }: Pick<LightInput, 'space' | 'kind' | 'purpose'>): string {
  return [space.trim() || wholeHome, kind, purpose].map(foldText).join('\n')
}

function lightKey(light: LightInput): string {
  return [placeKey(light), light.lengthCm, light.watts, light.kelvin].join('\n')
}

export function lightListed(listed: LightInput[], input: LightInput): boolean {
  return listed.some((light) => lightKey(light) === lightKey(input))
}

export function lightsNotListed(listed: LightInput[], inputs: LightInput[]): LightInput[] {
  return inputs.filter((input) => !listed.some((light) => lightKey(light) === lightKey(input) || (input.purpose !== '' && placeKey(light) === placeKey(input))))
}

export function lightRequestListed(listed: Pick<LightInput, 'space' | 'purpose'>[], { space, purpose }: LightAdditionInput): boolean {
  return listed.some((line) => foldText(line.space) === foldText(space.trim() || wholeHome) && foldText(line.purpose) === foldText(purpose))
}

export function lightCount(lights: TotalledLight[]): number {
  return lights.filter((light) => !isStripLight(light) && !isRequestedLight(light)).reduce((sum, { quantity }) => sum + quantity, 0)
}

function stripLength(lights: TotalledLight[]): number {
  return lights.reduce((sum, { lengthCm }) => sum + (lengthCm ?? 0), 0)
}

export function lightAmountText(lights: TotalledLight[]): string {
  const count = lightCount(lights)
  const length = stripLength(lights)
  return [count > 0 && `${count} 盞`, length > 0 && `燈條 ${length} cm`].filter(Boolean).join('、')
}

function kindOrder(kind: string): number {
  const index = lightKinds.findIndex((known) => known.kind === kind)
  return index < 0 ? lightKinds.length : index
}

export function lightTotals(lights: TotalledLight[]): { count: number; kinds: { kind: string; count: number }[]; stripCm: number } {
  const kinds = [...new Set(lights.filter((light) => !isStripLight(light) && !isRequestedLight(light)).map(({ kind }) => kind))].sort((a, b) => kindOrder(a) - kindOrder(b))
  return { count: lightCount(lights), kinds: kinds.map((kind) => ({ kind, count: lightCount(lights.filter((light) => light.kind === kind)) })), stripCm: stripLength(lights) }
}

export function lightsTotalText(lights: TotalledLight[]): string {
  const { count, kinds, stripCm } = lightTotals(lights)
  const each = kinds.map((known) => `${known.kind} ${known.count}`).join('、')
  return [count > 0 && `共 ${count} 盞：${each}`, stripCm > 0 && `燈條共 ${stripCm} cm`].filter(Boolean).join('；')
}

function changed(label: string, before: string, after: string): string {
  if (before === after) {
    return ''
  }
  return after ? `${label}${before ? ` ${before} 改成 ${after}` : `填了 ${after}`}` : `${label}拿掉了`
}

function lineChanges(before: LightInput, after: LightInput): string[] {
  const changes = [
    before.space !== after.space && `移到${after.space}`,
    before.kind !== after.kind && `改成${after.kind}`,
    amountText(before) !== amountText(after) && (isStripLight(after) ? `長度 ${amountText(before)} 改成 ${amountText(after)}` : `數量 ${before.quantity} 改成 ${after.quantity}`),
    changed('瓦數', wattsText(before), wattsText(after)),
    changed('色溫', kelvinText(before.kelvin), kelvinText(after.kelvin)),
    changed('位置', before.purpose, after.purpose),
    changed('型號', before.model, after.model),
    changed('開孔', before.hole, after.hole),
    before.note !== after.note && (after.note ? `備註改成「${after.note}」` : '備註拿掉了'),
  ].filter(Boolean)
  return changes.length > 0 ? [`「${lightTitle(before)}」${changes.join('，')}`] : []
}

export function lightChanges<L extends LightInput & { id: number }>(before: L[], after: L[]): string[] {
  return listChanges(before, after, (line) => (isRequestedLight(line) ? lightTitle(line) : `${lightTitle(line)} ${amountText(line)}`), lineChanges)
}

export function lightsMessage(caseData: MessageCase, again: boolean): string {
  const what = again
    ? '的燈具表有更新，改了哪裡都標在最上面，麻煩點連結再看一次並按確認：'
    : '每個空間用哪些燈、幾盞、黃光還是白光都排好了。麻煩點連結看看，想更亮、更柔或多加一盞可以直接寫，沒問題請按確認，師傅會照這張表開孔裝燈：'
  return toCaseClient(caseData, `「${caseData.name}」${what}`)
}
