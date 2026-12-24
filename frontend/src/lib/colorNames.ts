import type { ProposalColor } from '../api/types.ts'
import { type Oklab, oklabOf, rgbOf } from './colorMath.ts'
import { presetColors } from './proposals.ts'

const moreColors: ProposalColor[] = [
  { name: '純白', hex: '#fbfbfa' },
  { name: '米白', hex: '#eae3d2' },
  { name: '燕麥', hex: '#ddd3c2' },
  { name: '卡其', hex: '#b5a382' },
  { name: '駝色', hex: '#b58a5f' },
  { name: '焦糖', hex: '#9c6236' },
  { name: '柚木', hex: '#93653f' },
  { name: '深咖啡', hex: '#46322a' },
  { name: '灰褐', hex: '#857567' },
  { name: '可可灰', hex: '#a69a8f' },
  { name: '霧灰', hex: '#b4b8b8' },
  { name: '鐵灰', hex: '#53585b' },
  { name: '深灰', hex: '#3b3f41' },
  { name: '淺藍', hex: '#c3d3dc' },
  { name: '灰藍', hex: '#5f7686' },
  { name: '深藍', hex: '#263c55' },
  { name: '淺灰綠', hex: '#c3cdbf' },
  { name: '鼠尾草綠', hex: '#97a68e' },
  { name: '橄欖綠', hex: '#6f7250' },
  { name: '灰綠', hex: '#637a6c' },
  { name: '藕粉', hex: '#d9bdb3' },
  { name: '乾燥玫瑰', hex: '#ab7d78' },
  { name: '酒紅', hex: '#6d2f34' },
  { name: '芥末黃', hex: '#c89b3c' },
  { name: '鵝黃', hex: '#eed9a0' },
]

const namedColors = [...presetColors, ...moreColors].map(({ name, hex }) => ({ name, lab: oklabOf(rgbOf(hex)) }))

const hueWeight = 2.5

function lookApart(a: Oklab, b: Oklab): number {
  return Math.hypot(a[0] - b[0], hueWeight * (a[1] - b[1]), hueWeight * (a[2] - b[2]))
}

export function suggestedColorName(hex: string, taken: string[] = []): string {
  const lab = oklabOf(rgbOf(hex))
  const [nearest] = namedColors.filter(({ name }) => !taken.includes(name)).toSorted((a, b) => lookApart(a.lab, lab) - lookApart(b.lab, lab))
  return nearest?.name ?? ''
}
