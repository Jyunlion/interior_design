import type { QuoteUsualItems, TradeLesson, UsualItem } from '../api/types.ts'
import { formatMoney, halfWidth } from './format.ts'
import type { DraftItem } from './items.ts'
import { sameTrade, tradeKey } from './tradeKey.ts'

export type MissingItem = {
  keys: string[]
  title: string
  trade: string
  name: string
  unit: string
  unitPrice: number
  reason: string
  quotes: number
  detail?: boolean
}

export type TradeDetails = { trade: string; items: MissingItem[] }

export type MissingGroups = { main: MissingItem[]; details: TradeDetails[] }

export type QuotedWork = Pick<DraftItem, 'trade' | 'name' | 'note' | 'brandModel' | 'space'>

type QuotedLine = { trade: string; tradeKey: string; wholeTrade: string; name: string; space: string; text: string; removal: boolean }

type ContentRule = {
  key: string
  trade: string
  name: string
  unit: string
  reason: string
  needs: (line: QuotedLine) => boolean
  satisfiedBy: RegExp
  sameWork: RegExp
}

const removalWords = /拆除|打除|敲除/
const repairWords = /拆除後|修補/

const contentRules: ContentRule[] = [
  {
    key: 'rule:waste',
    trade: '拆除',
    name: '廢棄物清運',
    unit: '車',
    reason: '有拆除，沒有清運',
    needs: (line) => line.removal,
    satisfiedBy: /清運|運棄|載運|廢棄物|廢料|垃圾/,
    sameWork: /清運|運棄|廢棄物|垃圾/,
  },
  {
    key: 'rule:repair',
    trade: '泥作',
    name: '拆除後牆地面修補',
    unit: '式',
    reason: '有打牆或打磚，沒有修補',
    needs: (line) => line.removal && /牆|隔間|磚|地坪/.test(line.name),
    satisfiedBy: /修補|粉光|泥作|砌|磚|整平|補平|水泥|地板|木作|批土/,
    sameWork: /修補/,
  },
  {
    key: 'rule:waterproof',
    trade: '防水',
    name: '浴室防水',
    unit: '坪',
    reason: '浴室有貼磚，沒有防水',
    needs: (line) => !line.removal && /磁磚|貼磚|地磚|壁磚|石英磚|馬賽克/.test(line.name) && /浴|廁|衛生間|淋浴/.test(line.name + line.space),
    satisfiedBy: /防水/,
    sameWork: /防水/,
  },
  {
    key: 'rule:paint',
    trade: '油漆',
    name: '天花板批土刷漆',
    unit: '坪',
    reason: '有木作天花板，沒有油漆',
    needs: (line) => !line.removal && sameTrade(line.trade, '木作') && line.name.includes('天花') && !/pvc|塑膠|鋁|免漆|輕鋼架/.test(line.text),
    satisfiedBy: /漆|塗|批土|壁紙|貼皮|裱/,
    sameWork: /漆|批土/,
  },
]

export function compactName(text: string): string {
  return halfWidth(text).toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
}

export function quotedWork(items: DraftItem[]): QuotedWork[] {
  return items.filter((item) => item.name.trim() !== '' && !item.deduction).map(({ trade, name, note, brandModel, space }) => ({ trade, name, note, brandModel, space }))
}

function quotedLines(work: QuotedWork[]): QuotedLine[] {
  return work.map((item) => {
    const name = compactName(item.name)
    const removal = !repairWords.test(name) && (removalWords.test(name) || (sameTrade(item.trade, '拆除') && !/清運|運棄|廢棄物|垃圾|保護/.test(name)))
    return {
      trade: item.trade,
      tradeKey: tradeKey(item.trade),
      wholeTrade: tradeKey(name.replace(/費用?$/, '')),
      name,
      space: item.space ?? '',
      text: compactName(`${item.trade}${item.name}${item.note}${item.brandModel}`),
      removal,
    }
  })
}

const shortestSharedName = 3

function quotesItem(lines: QuotedLine[], item: UsualItem): boolean {
  const trade = tradeKey(item.trade)
  return lines.some(
    (line) =>
      line.text.includes(item.key) ||
      (trade !== '' && line.wholeTrade === trade) ||
      (line.name.length >= shortestSharedName && item.key.includes(line.name) && trade !== '' && line.tradeKey === trade),
  )
}

function quotesTrade(lines: QuotedLine[], key: string): boolean {
  const words = compactName(key)
  return lines.some((line) => line.tradeKey === key || (key.length >= 2 && line.text.includes(words)))
}

function fromUsual(item: UsualItem): MissingItem {
  return { keys: [`item:${item.key}`], title: item.name, trade: item.trade, name: item.name, unit: item.unit, unitPrice: item.lastUnitPrice, reason: '', quotes: item.quotes }
}

function missingFromHabit(usual: QuoteUsualItems, lines: QuotedLine[]): MissingItem[] {
  const trades = usual.trades.filter((trade) => !quotesTrade(lines, trade.key) && !quotesItem(lines, trade.top))
  const absent = new Set(trades.map((trade) => trade.key))
  const items = usual.items.filter((item) => !absent.has(tradeKey(item.trade)) && !quotesItem(lines, item))
  return [
    ...trades.map((trade) => ({ ...fromUsual(trade.top), keys: [`trade:${trade.key}`], title: trade.trade, reason: `整個工種都沒有，常報「${trade.top.name}」`, quotes: trade.quotes })),
    ...items.map((item) => ({ ...fromUsual(item), detail: true })),
  ].sort((a, b) => b.quotes - a.quotes)
}

function missingFromContent(lines: QuotedLine[], usual: UsualItem[]): (MissingItem & { sameWork: RegExp })[] {
  return contentRules
    .filter((rule) => lines.some(rule.needs) && !lines.some((line) => !(line.removal && rule.key === 'rule:repair') && rule.satisfiedBy.test(line.text)))
    .map((rule) => {
      const habit = usual.find((item) => rule.sameWork.test(item.name))
      const base = habit ? fromUsual(habit) : { keys: [], title: rule.name, trade: rule.trade, name: rule.name, unit: rule.unit, unitPrice: 0, quotes: 0 }
      return { ...base, keys: [rule.key, ...base.keys], reason: rule.reason, sameWork: rule.sameWork }
    })
}

export function missingItems(usual: QuoteUsualItems, work: QuotedWork[]): MissingItem[] {
  const lines = quotedLines(work)
  if (lines.length === 0) {
    return []
  }
  const certain = missingFromContent(lines, usual.items)
  const habits = missingFromHabit(usual, lines)
  const merged = certain.map(({ sameWork, ...item }) => {
    const covered = habits.filter((habit) => sameWork.test(habit.name) || sameWork.test(habit.title))
    return { ...item, keys: [...new Set([...item.keys, ...covered.flatMap((habit) => habit.keys)])] }
  })
  return [...merged, ...habits.filter((habit) => !certain.some(({ sameWork }) => sameWork.test(habit.name) || sameWork.test(habit.title)))]
}

export function forgottenItems(usual: QuoteUsualItems, work: QuotedWork[], leftOut: QuotedWork[]): MissingItem[] {
  const missing = missingItems(usual, work)
  if (leftOut.length === 0) {
    return missing
  }
  const besides = new Set(missingItems(usual, [...work, ...leftOut]).flatMap(({ keys }) => keys))
  return missing.filter(({ keys }) => keys.some((key) => besides.has(key)))
}

export function splitUnneeded(missing: MissingItem[], unneeded: string[]): { needed: MissingItem[]; skipped: MissingItem[] } {
  const skip = (item: MissingItem) => item.keys.some((key) => unneeded.includes(key))
  return { needed: missing.filter((item) => !skip(item)), skipped: missing.filter(skip) }
}

export function splitDetails(needed: MissingItem[]): MissingGroups {
  const details: TradeDetails[] = []
  for (const item of needed.filter(({ detail }) => detail)) {
    const listed = details.find(({ trade }) => sameTrade(trade, item.trade))
    if (listed) {
      listed.items.push(item)
    } else {
      details.push({ trade: item.trade, items: [item] })
    }
  }
  return { main: needed.filter(({ detail }) => !detail), details }
}

const lessonKey = ({ key }: TradeLesson) => `lesson:${key}`

export type QuoteLesson = { keys: string[]; trade: string; text: string }

export function relevantLessons(usual: QuoteUsualItems | null, work: QuotedWork[]): QuoteLesson[] {
  const quoted = new Set(work.map(({ trade }) => tradeKey(trade)))
  return (usual?.lessons ?? [])
    .filter((lesson) => quoted.has(lesson.key) && !usual?.unneeded.includes(lessonKey(lesson)))
    .map((lesson) => ({ keys: [lessonKey(lesson)], trade: lesson.trade, text: `最近 ${lesson.cases} 案實際比報的多花約 ${lesson.percent}%` }))
}

export function missingTitle({ main, details }: MissingGroups, lessons: QuoteLesson[] = []): string {
  const taught = lessons.length > 0 ? `${lessons.map(({ trade }) => trade).join('、')}以前報少了` : ''
  if (taught && main.length === 0) {
    return taught
  }
  if (taught) {
    return `可能漏了 ${main.length} 項，${taught}`
  }
  if (main.length > 0) {
    return `可能漏了 ${main.length} 項`
  }
  return details.length > 0 ? '常報的工種都有了，還有細項可以看' : '常報的項目都看過了'
}

export function habitText(item: MissingItem, pastQuotes: number): string {
  const often = item.quotes === 0 ? '' : item.quotes >= pastQuotes ? '每次都有' : `過去 ${pastQuotes} 份有 ${item.quotes} 份`
  const price = item.unitPrice > 0 ? `上次 ${formatMoney(item.unitPrice)}／${item.unit}` : '單價要自己填'
  return [often, price].filter(Boolean).join('・')
}
