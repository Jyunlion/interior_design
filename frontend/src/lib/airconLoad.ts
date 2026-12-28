import type { AirconArea, AirconInput } from '../api/types.ts'
import { isRequestedAircon, kilowatts } from './airconUnits.ts'
import { foldText } from './clientList.ts'
import { cm2PerPing } from './measurements.ts'

export const kcalPerPing = [450, 550] as const
export const extraPerCondition = [10, 20] as const
export const highCeilingCm = 300
const kcalPerKw = 860
const smallMargin = 0.95
const largeMargin = 1.4

type Conditions = Pick<AirconInput, 'space' | 'alsoCools' | 'westSun' | 'topFloor'>

export type AirconLoad = { spaces: string[]; unmeasured: string[]; pings: number; conditions: string[]; leastKw: number; mostKw: number }

export type AirconVerdict = 'small' | 'fits' | 'large' | 'open'

export const verdictLabels: Record<AirconVerdict, string> = { small: '可能太小', fits: '大小差不多', large: '可能太大', open: '大小還沒填' }

export function roomsIn(alsoCools: string): string[] {
  return alsoCools.split('、').map((room) => room.trim()).filter(Boolean)
}

export function toggledRoom(alsoCools: string, room: string): string {
  const rooms = roomsIn(alsoCools)
  return (rooms.includes(room) ? rooms.filter((other) => other !== room) : [...rooms, room]).join('、')
}

export function otherRooms(areas: AirconArea[], space: string, alsoCools: string): string[] {
  return [...new Set([...areas.map((area) => area.space), ...roomsIn(alsoCools)])].filter((room) => foldText(room) !== foldText(space))
}

export function loadOf(areas: AirconArea[], units: Conditions[]): AirconLoad | null {
  const spaces = [...new Set(units.flatMap(({ space, alsoCools }) => [space, ...roomsIn(alsoCools)]))]
  const measuredIn = (space: string) => areas.filter((area) => foldText(area.space) === foldText(space))
  const measured = spaces.flatMap(measuredIn)
  const areaCm2 = measured.reduce((sum, area) => sum + area.areaCm2, 0)
  if (units.length === 0 || measuredIn(units[0].space).length === 0 || areaCm2 <= 0) {
    return null
  }
  const conditions = [
    units.some(({ westSun }) => westSun) && '西曬',
    units.some(({ topFloor }) => topFloor) && '頂樓',
    measured.some(({ heightCm }) => heightCm > highCeilingCm) && `天花高過 ${highCeilingCm / 100} 公尺`,
  ].filter((name) => name !== false)
  const pings = areaCm2 / cm2PerPing
  const kw = (end: 0 | 1) => (pings * kcalPerPing[end] * (100 + conditions.length * extraPerCondition[end])) / 100 / kcalPerKw
  return { spaces, unmeasured: spaces.filter((space) => measuredIn(space).length === 0), pings, conditions, leastKw: Math.floor(kw(0) * 10) / 10, mostKw: Math.ceil(kw(1) * 10) / 10 }
}

export function rangeText({ leastKw, mostKw }: Pick<AirconLoad, 'leastKw' | 'mostKw'>): string {
  return `${leastKw.toFixed(1)}–${mostKw.toFixed(1)} kW`
}

export function loadBasis({ spaces, unmeasured, pings, conditions, ...range }: AirconLoad): string[] {
  return [
    `面積約 ${pings.toFixed(1)} 坪（${spaces.filter((space) => !unmeasured.includes(space)).join('、')}），用丈量的長乘寬。${unmeasured.length > 0 ? `${unmeasured.join('、')}還沒量，沒算進去。` : ''}`,
    `每坪抓 ${kcalPerPing.join('–')} kcal/h。${conditions.length > 0 ? `${conditions.join('、')}，${conditions.length > 1 ? '每一項' : ''}多抓 ${extraPerCondition.join('–')}%。` : '有西曬、頂樓或天花特別高，會再多抓。'}`,
    `860 kcal/h 約 1 kW，換算後是 ${rangeText(range)}。`,
    '這是台灣常見的抓法，只是估的：沒算窗戶大小、隔熱、人數和開伙。真正要多大，請冷氣廠商到現場確認。',
  ]
}

export type SpaceCooling = { load: AirconLoad; verdict: AirconVerdict; listedW: number }

export function coolingOf(areas: AirconArea[], space: string, listed: AirconInput[]): SpaceCooling | null {
  const units = listed.filter((aircon) => aircon.space === space && !isRequestedAircon(aircon))
  const load = loadOf(areas, units)
  if (!load) {
    return null
  }
  const listedW = units.reduce((sum, { coolingW, quantity }) => sum + (coolingW ?? 0) * quantity, 0)
  const kw = listedW / 1000
  const verdict = units.some(({ coolingW }) => coolingW === null) ? 'open' : kw < load.leastKw * smallMargin ? 'small' : kw > load.mostKw * largeMargin ? 'large' : 'fits'
  return { load, verdict, listedW }
}

export function coolingNote({ load, verdict, listedW }: SpaceCooling): string {
  return verdict === 'open' ? `估 ${rangeText(load)}` : `估 ${rangeText(load)}，表上 ${kilowatts(listedW)}`
}

const commonSizes = [2200, 2800, 3600, 4100, 5000, 6300, 7200, 8000]

export function sizesToOffer(load: AirconLoad | null, chosen: number | null): number[] {
  const near = load ? commonSizes.filter((watts) => watts >= load.leastKw * 1000 * smallMargin && watts <= load.mostKw * 1000 * 1.25) : commonSizes.slice(0, 6)
  return [...new Set([...near, ...(chosen === null ? [] : [chosen])])].sort((a, b) => a - b)
}

const watts = { least: 1000, most: 30000 }

export type KwReading = { coolingW: number | null; doubt: string }

export function readKilowatts(text: string): KwReading {
  const typed = text.normalize('NFKC').replace(/kw/i, '').replaceAll(',', '').trim()
  if (typed === '') {
    return { coolingW: null, doubt: '' }
  }
  const coolingW = /^\d+(\.\d*)?$|^\.\d+$/.test(typed) ? Math.round(Number(typed) * 1000) : Number.NaN
  if (coolingW >= watts.least && coolingW <= watts.most) {
    return { coolingW, doubt: '' }
  }
  const fromKcal = Math.round(Number(typed) / kcalPerKw * 10) / 10
  return { coolingW: null, doubt: fromKcal >= 1 && fromKcal <= 30 ? `單位是 kW。${typed} kcal/h 約 ${fromKcal} kW` : '請填 1 到 30 kW，還沒定就留空' }
}
