import type { LightInput } from '../api/types.ts'
import { countForMiddle } from './brightness.ts'
import { stripKind } from './lights.ts'

type Preset = { kind: string; watts: number; quantity: number; purpose: string; fills?: boolean }

const downlights = (watts: number, quantity: number): Preset => ({ kind: '嵌燈', watts, quantity, purpose: '天花', fills: true })
const strip = (purpose: string): Preset => ({ kind: stripKind, watts: 10, quantity: 1, purpose })

const roomPresets: [RegExp, Preset[]][] = [
  [/浴|廁|洗手間/, [downlights(9, 2), { kind: '壁燈', watts: 7, quantity: 1, purpose: '鏡前' }]],
  [/陽台|陽臺|露台/, [{ kind: '吸頂燈', watts: 16, quantity: 1, purpose: '天花' }]],
  [/廚/, [downlights(12, 4), strip('吊櫃下檯面')]],
  [/餐廳/, [{ kind: '吊燈', watts: 12, quantity: 1, purpose: '餐桌上方' }, downlights(9, 2)]],
  [/客廳/, [downlights(9, 6), strip('天花間接光')]],
  [/書房/, [downlights(12, 4)]],
  [/玄關|走道|走廊/, [downlights(7, 2)]],
  [/臥|房間|客房|小孩房|兒童房|孝親房|長輩房|和室/, [downlights(9, 4), { kind: '壁燈', watts: 7, quantity: 2, purpose: '床頭兩側' }]],
]

export function lightPresetsFor(space: string, areaCm2: number, kelvin: number | null): LightInput[] {
  const presets = roomPresets.find(([pattern]) => pattern.test(space))?.[1] ?? []
  const lights = presets.map(({ kind, watts, quantity, purpose }): LightInput => ({ space, kind, quantity, lengthCm: null, watts, kelvin, purpose, model: '', hole: '', note: '' }))
  if (areaCm2 <= 0) {
    return lights
  }
  return lights.map((light, index) => {
    const { fills, watts } = presets[index]
    return fills ? { ...light, quantity: countForMiddle(space, areaCm2, watts, lights.filter((other) => other !== light)) } : light
  })
}
