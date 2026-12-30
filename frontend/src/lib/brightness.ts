import type { LightInput, LightSpace } from '../api/types.ts'
import { foldText } from './clientList.ts'
import { isRequestedLight, isStripLight, lengthMissing } from './lights.ts'
import { cm2PerPing } from './measurements.ts'

export const lumensPerWatt = 90
export const directShare = 0.5
export const indirectShare = 0.25

const dimMargin = 0.8
const brightMargin = 1.25
const cmPerMetre = 100
const cm2PerSquareMetre = 10000

export type LuxRange = [least: number, most: number]

const roomRanges: [RegExp, LuxRange][] = [
  [/書房|工作室|閱讀/, [400, 750]],
  [/廚/, [300, 600]],
  [/浴|廁|洗手間|衛生間/, [150, 300]],
  [/陽台|陽臺|露台/, [50, 150]],
  [/玄關|走道|走廊|樓梯/, [75, 200]],
  [/小孩|兒童|遊戲/, [150, 300]],
  [/臥|客房|孝親|長輩|和室/, [100, 200]],
  [/客廳|餐廳|起居/, [150, 300]],
]

const anyRoom: LuxRange = [100, 300]

export function luxRangeOf(space: string): LuxRange {
  return roomRanges.find(([pattern]) => pattern.test(space))?.[1] ?? anyRoom
}

function enoughBetween([least, most]: LuxRange): LuxRange {
  return [least * dimMargin, most * brightMargin]
}

export type Brightness =
  | { state: 'noArea' }
  | { state: 'noWatts'; names: string[] }
  | { state: 'dim' | 'enough' | 'bright'; lux: number; range: LuxRange; directWatts: number; stripWatts: number; lumens: number; areaCm2: number }

function wattsOf(light: LightInput): number {
  return (light.watts ?? 0) * (isStripLight(light) ? (light.lengthCm ?? 0) / cmPerMetre : light.quantity)
}

function sum(numbers: number[]): number {
  return numbers.reduce((total, each) => total + each, 0)
}

function rounded(value: number, step: number): number {
  return Math.round(value / step) * step
}

export function measuredArea(rooms: { lengthCm: number; widthCm: number }[]): number {
  return sum(rooms.map(({ lengthCm, widthCm }) => lengthCm * widthCm))
}

export function brightnessOf(space: string, areaCm2: number, listed: LightInput[]): Brightness | null {
  const lights = listed.filter((light) => !isRequestedLight(light))
  if (lights.length === 0) {
    return null
  }
  if (areaCm2 <= 0) {
    return { state: 'noArea' }
  }
  const unknown = lights.filter((light) => light.watts === null || lengthMissing(light))
  if (unknown.length > 0) {
    return { state: 'noWatts', names: [...new Set(unknown.map(({ purpose, kind }) => purpose || kind))] }
  }
  const directWatts = sum(lights.filter((light) => !isStripLight(light)).map(wattsOf))
  const stripWatts = sum(lights.filter(isStripLight).map(wattsOf))
  const useful = (directWatts * directShare + stripWatts * indirectShare) * lumensPerWatt
  const lux = rounded(useful / (areaCm2 / cm2PerSquareMetre), 10)
  const range = luxRangeOf(space)
  const [dimBelow, brightAbove] = enoughBetween(range)
  const state = lux < dimBelow ? 'dim' : lux > brightAbove ? 'bright' : 'enough'
  return { state, lux, range, directWatts, stripWatts, lumens: rounded((directWatts + stripWatts) * lumensPerWatt, 100), areaCm2 }
}

export function countForMiddle(space: string, areaCm2: number, watts: number, others: LightInput[]): number {
  const [least, most] = luxRangeOf(space)
  const wanted = (((least + most) / 2) * areaCm2) / cm2PerSquareMetre / lumensPerWatt
  const already = sum(others.map((light) => wattsOf(light) * (isStripLight(light) ? indirectShare : directShare)))
  return Math.min(Math.max(Math.round((wanted - already) / (watts * directShare)), 1), 30)
}

export const brightnessLabels: Record<'dim' | 'enough' | 'bright', string> = { dim: '偏暗', enough: '剛好', bright: '偏亮' }

const count = new Intl.NumberFormat('en-US')

function wattsLine(directWatts: number, stripWatts: number): string {
  return [directWatts > 0 && `燈 ${Math.round(directWatts)}W`, stripWatts > 0 && `燈條 ${Math.round(stripWatts)}W`].filter(Boolean).join('、')
}

type Judged = Extract<Brightness, { lux: number }>

export function placeOnScale({ state, lux, range }: Pick<Judged, 'state' | 'lux' | 'range'>): number {
  const [dimBelow, brightAbove] = enoughBetween(range)
  const part = { dim: [0, dimBelow], enough: [dimBelow, brightAbove], bright: [brightAbove, brightAbove * 2] }[state]
  const within = Math.min((lux - part[0]) / (part[1] - part[0]), 1)
  return Math.round(((Object.keys(brightnessLabels).indexOf(state) + within) / 3) * 100)
}

export function brightnessBasis(space: string, { lux, range, directWatts, stripWatts, lumens, areaCm2 }: Judged): string {
  return `${space} ${(areaCm2 / cm2PerPing).toFixed(1)} 坪，${wattsLine(directWatts, stripWatts)}，約 ${count.format(lumens)} 流明，平均約 ${lux} lux；${space}一般抓 ${range[0]} 到 ${range[1]} lux。`
}

export const brightnessMethod = [
  `面積用丈量的長乘寬，每瓦約 ${lumensPerWatt} 流明；直接照下來的光算一半照到地面和桌面，燈條的間接光算四分之一。`,
  '只是估個大概：沒算自然光、天花高度、牆面顏色和燈的角度，看書、切菜的地方要另外補燈。',
]

export function spaceOf(spaces: LightSpace[], written: string): LightSpace | undefined {
  return spaces.find(({ names, name }) => [name, ...names].some((known) => foldText(known) === foldText(written)))
}

export function lightsIn<L extends { space: string }>({ name, names }: Pick<LightSpace, 'name' | 'names'>, lights: L[]): L[] {
  const written = new Set([name, ...names].map(foldText))
  return lights.filter(({ space }) => written.has(foldText(space)))
}
