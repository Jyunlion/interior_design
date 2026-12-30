import type { CaseFurnishings, Furnishing, FurnishingPlacement, FurnishingRoom } from '../api/types.ts'
import { wholeHome } from './clientList.ts'
import { addDays, formatDay, monthDay } from './dateText.ts'
import { unbrokenMoney } from './format.ts'
import { toCaseClient } from './myWords.ts'
import { priceDeltaText } from './selectionPrice.ts'

export type BlockKind = 'idea' | 'again' | 'unasked' | 'choosing' | 'to_order' | 'no_date' | 'overdue' | 'late' | 'to_buy' | 'client_late'

export type BlockGroup = { kind: BlockKind; title: string; items: Furnishing[]; detail: string }

const blockTitles: Record<BlockKind, string> = {
  overdue: '過了到貨日還沒到',
  late: '會比擺場晚到',
  client_late: '業主的日期趕不上',
  to_order: '還沒下訂',
  again: '業主都不要，要再找',
  idea: '還沒找款式',
  unasked: '還沒請業主選',
  choosing: '等業主選',
  to_buy: '業主還沒買',
  no_date: '沒寫哪天到',
}

const blockOrder = Object.keys(blockTitles) as BlockKind[]

const blockOfState: Partial<Record<Furnishing['state'], BlockKind>> = { idea: 'idea', again: 'again', unasked: 'unasked', choosing: 'choosing', to_order: 'to_order' }

function blockOf({ state, late, overdue, expectedOn }: Furnishing): BlockKind {
  const settled = blockOfState[state]
  if (settled) {
    return settled
  }
  if (state === 'ordered') {
    return overdue ? 'overdue' : late ? 'late' : expectedOn ? 'late' : 'no_date'
  }
  return late || overdue ? 'client_late' : 'to_buy'
}

export type KeyedRoom = { name: string; items: { key: string; item: Furnishing }[] }

export function keyedRooms(rooms: FurnishingRoom[]): KeyedRoom[] {
  return rooms.map(({ name, items }) => {
    const seen = new Map<string, number>()
    return {
      name,
      items: items.map((item) => {
        const before = seen.get(item.name) ?? 0
        seen.set(item.name, before + 1)
        return { key: `${name}/${item.name}${before > 0 ? `/${before}` : ''}`, item }
      }),
    }
  })
}

export function furnishingTitle({ space, name }: Pick<Furnishing, 'space' | 'name'>): string {
  return [space, name].filter(Boolean).join(' ')
}

function decideText(day: string, passed: boolean): string {
  return `${monthDay(day)} ${passed ? '就該決定了' : '前要決定'}`
}

function detailOf(kind: BlockKind, items: Furnishing[], today: string): string {
  if (kind === 'unasked' || kind === 'choosing') {
    const [first] = items.flatMap(({ decideBy }) => decideBy || []).sort()
    return first ? decideText(first, first < today) : ''
  }
  if (kind !== 'to_order') {
    return ''
  }
  const [first] = items.flatMap(({ orderBy }) => orderBy || []).sort()
  return first ? (first < today ? `該在 ${monthDay(first)} 前訂` : `最晚 ${monthDay(first)} 要訂`) : ''
}

export function placementBlocks(rooms: FurnishingRoom[], today: string): BlockGroup[] {
  const blocking = rooms.flatMap(({ items }) => items).filter(({ blocks }) => blocks)
  return blockOrder.flatMap((kind) => {
    const items = blocking.filter((item) => blockOf(item) === kind)
    return items.length > 0 ? [{ kind, title: blockTitles[kind], items, detail: detailOf(kind, items, today) }] : []
  })
}

export function placementSummary(rooms: FurnishingRoom[]): { text: string; clear: boolean } {
  const items = rooms.flatMap((room) => room.items)
  const blocking = items.filter(({ blocks }) => blocks).length
  const coming = items.filter(({ state, blocks }) => !blocks && (state === 'ordered' || state === 'bought')).length
  if (blocking > 0) {
    return { text: `擺場前還卡 ${blocking} 件`, clear: false }
  }
  return coming > 0 ? { text: `沒有卡住的，${coming} 件還在路上`, clear: true } : { text: '✓ 都到齊了，可以擺場', clear: true }
}

export function namesText(items: Furnishing[]): string {
  const names = items.slice(0, 3).map(furnishingTitle).join('、')
  return items.length > 3 ? `${names}…` : names
}

export function needsClientDates(rooms: FurnishingRoom[]): number {
  return rooms.flatMap(({ items }) => items).filter(({ itemId, state, neededBy, late, on }) => itemId && on && (state === 'to_buy' || state === 'bought') && (!neededBy || late)).length
}

export type StateTone = 'open' | 'wait' | 'late' | 'done'

export function stateText({ state, options = 0, orderBy, decideBy, expectedOn, neededBy, late, overdue }: Furnishing): { text: string; tone: StateTone } {
  const decide = decideBy ? `，${decideText(decideBy, Boolean(overdue))}` : ''
  switch (state) {
    case 'idea':
      return { text: '還沒找款式', tone: 'open' }
    case 'unasked':
      return { text: `${options > 1 ? `${options} 款，還沒請業主選` : '還沒請業主選'}${decide}`, tone: overdue ? 'late' : 'open' }
    case 'choosing':
      return { text: `${options > 1 ? `等業主選（${options} 款）` : '等業主確認'}${decide}`, tone: overdue ? 'late' : 'wait' }
    case 'again':
      return { text: '要再找款式', tone: 'late' }
    case 'to_order':
      return { text: orderBy ? `還沒下訂，最晚 ${monthDay(orderBy)}` : '還沒下訂', tone: overdue ? 'late' : 'open' }
    case 'ordered':
      return { text: expectedOn ? `已下訂，${monthDay(expectedOn)} 到` : '已下訂，沒寫到貨日', tone: late || overdue ? 'late' : 'wait' }
    case 'to_buy':
      return { text: neededBy ? `業主還沒買，${monthDay(neededBy)} 前要到` : '業主還沒買', tone: late || overdue ? 'late' : 'open' }
    case 'bought':
      return { text: neededBy ? `業主買了，${monthDay(neededBy)} 前到` : '業主買了', tone: late || overdue ? 'late' : 'wait' }
    case 'crew':
      return { text: '師傅自備', tone: 'done' }
    case 'kept':
      return { text: '沿用舊的', tone: 'done' }
    default:
      return { text: '到了', tone: 'done' }
  }
}

function rangeText(min: number, max: number): string {
  const amount = (value: number) => unbrokenMoney(Math.abs(value))
  return min === max ? priceDeltaText(min) : min >= 0 ? `加 ${amount(min)}～${amount(max).replace(/^NT\$\s*/u, '')}` : `${priceDeltaText(min)}～${priceDeltaText(max)}`
}

function estimateText(min: number, max: number): string {
  const high = Math.max(max, 0)
  const low = Math.max(min, 0)
  return high === 0 ? '' : low === high ? `約 ${unbrokenMoney(high)}` : `約 ${unbrokenMoney(low)}～${unbrokenMoney(high).replace(/^NT\$\s*/u, '')}`
}

const longestStyleName = 14

function styleName(spec: string): string {
  const letters = [...spec.trim()]
  return letters.length > longestStyleName ? `${letters.slice(0, longestStyleName).join('')}…` : letters.join('') || '沒寫規格的'
}

export function overBudgetLines({ overBudget = [], options = 1 }: Furnishing): string[] {
  return overBudget.map(({ spec, by }) => `${options > 1 ? `「${styleName(spec)}」` : ''}比預算多 ${unbrokenMoney(by)}`)
}

export function priceParts(item: Furnishing): string[] {
  const { price, budget, clientBuys, state } = item
  const budgeted = budget > 0 ? `預算\u00a0${unbrokenMoney(budget)}` : ''
  if (state === 'again') {
    return ['還沒定，不算進合計', budgeted].filter(Boolean)
  }
  const priced = price ? (clientBuys ? estimateText(price.min, price.max) : rangeText(price.min, price.max)) : ''
  const parts = [priced, budgeted].filter(Boolean)
  return parts.length > 0 || clientBuys ? parts : ['還沒寫價錢']
}

export type FurnishingTotal = { min: number; max: number; counted: number; included: number; unpriced: number; open: number; again: number }

const openStates: Furnishing['state'][] = ['idea', 'unasked', 'choosing', 'again']

function totalOf(items: Furnishing[]): FurnishingTotal {
  const total = { min: 0, max: 0, counted: 0, included: 0, unpriced: 0, open: 0, again: 0 }
  for (const { price, budget, clientBuys, state } of items) {
    total.open += openStates.includes(state) ? 1 : 0
    if (state === 'again') {
      total.again += 1
    } else if (price) {
      total.counted += 1
      total.min += clientBuys ? Math.max(price.min, 0) : price.min
      total.max += clientBuys ? Math.max(price.max, 0) : price.max
      total.included += !clientBuys && price.min === 0 && price.max === 0 ? 1 : 0
    } else if (budget > 0) {
      total.counted += 1
      total.min += budget
      total.max += budget
    } else {
      total.unpriced += 1
    }
  }
  return total
}

export function totals(rooms: FurnishingRoom[]): { studio: FurnishingTotal | null; client: FurnishingTotal | null } {
  const items = rooms.flatMap((room) => room.items).filter(({ state }) => state !== 'kept')
  const [studio, client] = [items.filter(({ clientBuys }) => !clientBuys), items.filter(({ clientBuys }) => clientBuys)]
  return { studio: studio.length > 0 ? totalOf(studio) : null, client: client.length > 0 ? totalOf(client) : null }
}

export function hasAmounts({ studio, client }: ReturnType<typeof totals>): boolean {
  return [studio, client].some((total) => total !== null && total.counted > 0)
}

export function totalText({ min, max, counted }: FurnishingTotal, clientBuys: boolean): string {
  if (min === 0 && max === 0) {
    return clientBuys || counted === 0 ? '還沒有金額' : '不加價'
  }
  return clientBuys ? estimateText(min, max) : rangeText(min, max)
}

export function totalNotes({ included, unpriced, open, again }: FurnishingTotal): string[] {
  const priced = [included > 0 && `${included} 項已含在報價`, unpriced > 0 && `${unpriced} 項沒寫金額`].filter(Boolean).join('、')
  const undecided = open > 0 ? `${open} 項還沒定${again > 0 ? `，業主不要的 ${again} 項沒算` : ''}` : ''
  return [priced, undecided].filter(Boolean)
}

const chosenOnTheLink: Furnishing['state'][] = ['unasked', 'choosing']

function askTitle(item: Furnishing): string {
  const { options = 1 } = item
  return options > 1 ? `${furnishingTitle(item)}（${options} 款選一款）` : furnishingTitle(item)
}

function decideLine(day: string, items: Furnishing[], today: string): string {
  const when = !day ? '這幾樣也麻煩您選' : day < today ? '這幾樣已經要決定了，麻煩先選' : `${formatDay(day)}前決定`
  return `${when}：${items.map(askTitle).join('、')}`
}

function ownLine(items: Furnishing[]): string {
  const named = items.map((item) => furnishingTitle(item) + (item.state === 'to_buy' && item.neededBy ? `（${formatDay(item.neededBy)}前要到）` : ''))
  return `您自己買的：${named.join('、')}`
}

export function askClientMessage({ caseName, clientName, rooms }: Pick<CaseFurnishings, 'caseName' | 'clientName' | 'rooms'>, today: string): string {
  const items = rooms.flatMap((room) => room.items)
  const asked = items.filter(({ state }) => chosenOnTheLink.includes(state))
  const dayOf = ({ decideBy = '' }: Furnishing) => (decideBy && decideBy < today ? addDays(today, -1) : decideBy)
  const days = [...new Set(asked.map(dayOf))].sort((a, b) => (a || '9').localeCompare(b || '9'))
  const own = items.filter(({ clientBuys, state }) => clientBuys && (chosenOnTheLink.includes(state) || state === 'to_buy'))
  const lines = [
    `「${caseName}」的軟裝要請您選款式：`,
    ...days.map((day) => decideLine(day, asked.filter((item) => dayOf(item) === day), today)),
    ...(own.length > 0 ? [ownLine(own)] : []),
    '麻煩在連結上看過、選好後直接確認：',
  ]
  return toCaseClient({ name: caseName, clientName }, lines.join('\n'), 'selection')
}

export function placementText({ on }: FurnishingPlacement): string {
  return on ? formatDay(on) : '還沒定'
}

export function placementNote({ on, fixed, estimateOn, waiting = [], unconfirmed }: FurnishingPlacement): { text: string; warning: boolean } {
  if (fixed && on) {
    return estimateOn && on < estimateOn ? { text: `照工班排程要到 ${formatDay(estimateOn)}才好`, warning: true } : { text: '你訂的日期', warning: false }
  }
  if (waiting.length > 0) {
    return { text: `${waiting.join('、')}還沒排，排好就有日期`, warning: true }
  }
  return on ? { text: unconfirmed ? '照排程估的，工班還沒確認' : '照工班排程', warning: false } : { text: '工班排好就有日期，也可以直接訂', warning: false }
}

const namesByRoom: [RegExp, string[]][] = [
  [/客|起居/u, ['沙發', '茶几', '單椅', '邊几', '地毯', '窗簾', '落地燈', '抱枕', '掛畫']],
  [/餐/u, ['餐桌', '餐椅', '吊燈', '餐櫃', '地毯', '掛畫']],
  [/臥|孩|孝親|長輩|房$/u, ['床架', '床墊', '床頭櫃', '窗簾', '床頭燈', '寢具', '斗櫃', '地毯', '全身鏡']],
  [/書|工作/u, ['書桌', '書椅', '檯燈', '窗簾', '單椅', '地毯']],
  [/玄/u, ['穿鞋椅', '全身鏡', '地墊', '掛畫', '壁燈']],
  [/陽|露/u, ['戶外桌', '戶外椅', '盆栽']],
]
const usualNames = ['窗簾', '地毯', '單椅', '邊几', '立燈', '掛畫', '全身鏡', '盆栽']

export function namesToOffer(space: string, { rooms, lamps }: Pick<CaseFurnishings, 'rooms' | 'lamps'>): string[] {
  const room = space.trim()
  const listed = new Set(rooms.flatMap(({ name, items }) => items.filter((item) => name === room || item.space === room).map((item) => item.name)))
  const planned = lamps.filter((lamp) => (lamp.space || wholeHome) === room).map(({ name }) => name)
  const usual = namesByRoom.find(([pattern]) => pattern.test(room))?.[1] ?? usualNames
  return [...new Set([...planned, ...usual])].filter((name) => !listed.has(name))
}

const curtain = /簾$|窗紗$|百葉窗$|木百葉$/u
const wiredLamp = /(?:吊燈|壁燈)$/u

export function furnishingTrade(name: string): string {
  return curtain.test(name) ? '窗簾' : wiredLamp.test(name) ? '' : '軟裝'
}

export function addStylePath(caseId: number, { space, name, clientBuys, itemId }: Pick<Furnishing, 'space' | 'name' | 'itemId'> & { clientBuys?: boolean }): string {
  const theirs: Record<string, string> = clientBuys && itemId ? { clientItem: String(itemId) } : {}
  return `/cases/${caseId}?${new URLSearchParams({ tab: 'selections', add: space, item: name, trade: furnishingTrade(name), ...theirs })}`
}

export function optionsPath(caseId: number, selectionId: number): string {
  return `/cases/${caseId}?${new URLSearchParams({ tab: 'selections', open: String(selectionId) })}`
}
