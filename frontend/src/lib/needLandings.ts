import type { LandingKind, LandingThing, Need, NeedInput, NeedLanding } from '../api/types.ts'
import { foldText, wholeHome } from './clientList.ts'
import { needStatusLabel } from './needs.ts'

type Thing = Pick<LandingThing, 'kind' | 'space' | 'name' | 'furnishing'>

const kindNames: Record<LandingKind, string> = { selection: '選材', cabinet: '櫃體', outlet: '開關插座', light: '燈具', door: '室內門', aircon: '冷氣', item: '家電家具', wish: '軟裝', drawing: '圖面' }

const mostLikely = 4
const listedNames = 3
const notWanted = '業主都不要，要再找'

const topics: [RegExp, (thing: Thing) => boolean][] = [
  [/收納|收得下|放得下|衣服|大衣|掛衣|鞋|雜物|展示|書櫃|櫃/, ({ kind }) => kind === 'cabinet'],
  [/插座|插頭|充電|usb|網路|電源|電器/, ({ kind }) => kind === 'outlet'],
  [/燈|亮|暗|照明|光線/, ({ kind }) => kind === 'light'],
  [/隔音|隱私|關門|門片|拉門/, ({ kind }) => kind === 'door'],
  [/冷氣|空調|悶熱|很熱|怕熱|直吹/, ({ kind }) => kind === 'aircon'],
  [/地板|地磚|磁磚|壁紙|牆面|油漆|顏色|耐磨|防滑|好清|好打掃|木紋/, ({ kind, furnishing }) => kind === 'selection' && !furnishing],
  [/沙發|床|餐桌|書桌|椅|窗簾|地毯|家具|冰箱|洗衣機|電視/, ({ kind, furnishing }) => kind === 'item' || kind === 'wish' || Boolean(furnishing)],
  [/動線|格局|隔間|中島|更衣室|開放式|多一間/, ({ kind }) => kind === 'drawing'],
]

export function thingKey({ kind, id, space, name }: Pick<LandingThing, 'kind' | 'id' | 'space' | 'name'>): string {
  return `${kind}:${id}:${space}/${name}`
}

export function kindName({ kind, furnishing }: Pick<Thing, 'kind' | 'furnishing'>): string {
  return kind === 'selection' && furnishing ? '軟裝' : kindNames[kind]
}

export function thingName({ space, name }: Pick<Thing, 'space' | 'name'>): string {
  return name.startsWith(space) ? name : `${space} ${name}`
}

function pairsIn(text: string): string[] {
  const folded = foldText(text).replace(/[^\p{L}\p{N}]/gu, '')
  return [...new Set([...folded].slice(1).map((_, at) => folded.slice(at, at + 2)))]
}

function sameSpace(need: Pick<NeedInput, 'space'>, thing: Thing): boolean {
  const [asked, placed] = [foldText(need.space), foldText(thing.space || thing.name)]
  return placed !== '' && asked !== '' && (placed.includes(asked) || asked.includes(placed))
}

function likeness(need: Pick<NeedInput, 'space' | 'text'>, thing: Thing): number {
  const text = foldText(need.text)
  const about = foldText(thing.name).replace(foldText(need.space), '')
  const words = pairsIn(about).filter((pair) => text.includes(pair)).length
  const topical = topics.some(([asked, fits]) => asked.test(text) && fits(thing))
  const near = sameSpace(need, thing)
  if (words === 0 && !(topical && (near || need.space === wholeHome || thing.kind === 'drawing'))) {
    return 0
  }
  return words * 3 + (topical ? 2 : 0) + (near ? 4 : 0)
}

function isLinked(landings: NeedLanding[], thing: LandingThing): boolean {
  return landings.some((landing) => !landing.gone && landing.space === thing.space && landing.name === thing.name && (landing.kind === 'wish' || (landing.kind === thing.kind && (landing.targetId === thing.id || landing.kind === 'selection'))))
}

export function freeThings({ landings = [] }: Pick<Need, 'landings'>, things: LandingThing[]): LandingThing[] {
  return things.filter((thing) => !isLinked(landings, thing))
}

export function likelyThings(need: Pick<Need, 'space' | 'text' | 'landings'>, things: LandingThing[]): LandingThing[] {
  return freeThings(need, things)
    .map((thing) => ({ thing, score: likeness(need, thing) }))
    .filter(({ score }) => score > 0)
    .toSorted((a, b) => b.score - a.score)
    .slice(0, mostLikely)
    .map(({ thing }) => thing)
}

export type ThingGroup = { name: string; things: LandingThing[] }

export function groupedThings(need: Pick<Need, 'space' | 'landings'>, things: LandingThing[]): ThingGroup[] {
  const free = freeThings(need, things)
  const near = free.filter((thing) => sameSpace(need, thing))
  const groups = new Map<string, LandingThing[]>(near.length > 0 ? [[`${need.space}的`, near]] : [])
  for (const thing of free.filter((other) => !near.includes(other))) {
    groups.set(kindName(thing), [...(groups.get(kindName(thing)) ?? []), thing])
  }
  return [...groups].map(([name, listed]) => ({ name, things: listed }))
}

export function changeText({ was = [], now = [] }: Pick<NeedLanding, 'was' | 'now'>): string {
  if (now.includes(notWanted)) {
    return notWanted
  }
  if (was.length === 0) {
    return ''
  }
  return now.length > 0 ? `${was.join('、')} → ${now.join('、')}` : `拿掉了${was.join('、')}`
}

function namesOf(landings: NeedLanding[]): string {
  const names = landings.map(thingName)
  return names.length > listedNames ? `${names.slice(0, listedNames).join('、')}等 ${names.length} 項` : names.join('、')
}

export type LandingSummary = { text: string; warn: boolean }

export function landingSummaries({ landings = [] }: Pick<Need, 'landings'>): LandingSummary[] {
  const [gone, standing] = [landings.filter((landing) => landing.gone), landings.filter((landing) => !landing.gone)]
  const changed = standing.filter((landing) => changeText(landing))
  return [
    ...(standing.length > 0 ? [{ text: `做在：${namesOf(standing)}`, warn: false }] : []),
    ...(changed.length > 0 ? [{ text: `「${namesOf(changed)}」改過，看一下還做不做得到`, warn: true }] : []),
    ...(gone.length > 0 ? [{ text: `接的「${namesOf(gone)}」刪掉了`, warn: true }] : []),
  ]
}

export function landingsToCheck(needs: Need[]): Need[] {
  return needs.filter(({ landings = [] }) => landings.some((landing) => landing.gone || changeText(landing)))
}

export type BookNeed = { id: number; text: string; where: string; detail: string }
export type BookNeedGroup = { space: string; needs: BookNeed[] }

function whereText(need: Need, words: (text: string) => string): Pick<BookNeed, 'where' | 'detail'> {
  const standing = (need.landings ?? []).filter(({ gone }) => !gone)
  if (need.status === 'planned' && standing.length > 0) {
    return { where: '', detail: standing.map((landing) => words(thingName(landing))).join('、') }
  }
  if (need.status === 'open') {
    return { where: '還在討論', detail: '' }
  }
  return { where: needStatusLabel(need, need.status), detail: words(need.skipReason) }
}

export function bookNeeds(needs: Need[], words: (text: string) => string): BookNeedGroup[] {
  const groups = new Map<string, BookNeed[]>()
  for (const need of needs.filter(({ priority }) => priority !== 'fact')) {
    groups.set(need.space, [...(groups.get(need.space) ?? []), { id: need.id, text: words(need.text), ...whereText(need, words) }])
  }
  return [...groups].map(([space, listed]) => ({ space: words(space), needs: listed }))
}
