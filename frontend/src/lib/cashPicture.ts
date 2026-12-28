import type { CashFlow, CashFlowItem, CashFlowWeek } from '../api/types.ts'
import type { CashFlowMode } from './cashFlow.ts'
import { monthDay, addDays } from './dateText.ts'
import { unbrokenMoney } from './format.ts'

export type DayBalance = { on: string; moneyIn: number; moneyOut: number; balance: number; receives: 'confirmed' | 'estimated' | null; studioCosts: string[] }

function counts(item: CashFlowItem, mode: CashFlowMode): boolean {
  return mode === 'all' || !item.estimated
}

type DatedItems = { weeks: Pick<CashFlowWeek, 'items'>[] }

function itemsOf(flow: DatedItems): CashFlowItem[] {
  return flow.weeks.flatMap((week) => week.items)
}

function sumOf(items: Pick<CashFlowItem, 'amount'>[]): number {
  return items.reduce((sum, { amount }) => sum + amount, 0)
}

export function dayBalances(flow: Pick<CashFlow, 'today' | 'days'> & DatedItems, opening: number, mode: CashFlowMode): DayBalance[] {
  const items = itemsOf(flow).filter((item) => counts(item, mode))
  let balance = opening
  return Array.from({ length: flow.days }, (_, index) => {
    const on = addDays(flow.today, index)
    const received = items.filter((item) => item.on === on && item.direction === 'in')
    const moneyIn = sumOf(received)
    const paid = items.filter((item) => item.on === on && item.direction === 'out')
    const moneyOut = sumOf(paid)
    const studioCosts = paid.flatMap((item) => (item.kind === 'studio_cost' ? [item.label] : []))
    balance += moneyIn - moneyOut
    const sure = received.some((item) => !item.estimated)
    return { on, moneyIn, moneyOut, balance, receives: received.length === 0 ? null : sure ? 'confirmed' : 'estimated', studioCosts }
  })
}

export type CashOutlook = { lowest: number; firstShort: number | null; estimatedFrom: number | null }

export function cashOutlook(days: DayBalance[], flow: DatedItems, mode: CashFlowMode): CashOutlook {
  const lowest = days.reduce((low, day, index) => (day.balance < days[low].balance ? index : low), 0)
  const firstShort = days.findIndex((day) => day.balance < 0)
  const estimatedDays = mode === 'all' ? itemsOf(flow).flatMap((item) => (item.estimated ? [item.on] : [])) : []
  const estimatedFrom = days.findIndex((day) => estimatedDays.includes(day.on))
  return { lowest, firstShort: firstShort < 0 ? null : firstShort, estimatedFrom: estimatedFrom < 0 ? null : estimatedFrom }
}

export function dipWithin(week: Pick<CashFlowWeek, 'start' | 'end'>, days: DayBalance[], endBalance: number): DayBalance | null {
  if (endBalance < 0) {
    return null
  }
  const short = days.filter((day) => day.on >= week.start && day.on <= week.end && day.balance < 0)
  return short.length === 0 ? null : short.reduce((low, day) => (day.balance < low.balance ? day : low))
}

export function collectable(flow: Pick<CashFlow, 'today' | 'weeks'>): CashFlowItem[] {
  return itemsOf(flow)
    .filter(({ kind, originalOn }) => kind === 'receivable' || kind === 'billing_ready' || ((kind === 'retention' || kind === 'deposit') && originalOn <= flow.today))
    .sort((a, b) => b.amount - a.amount || a.on.localeCompare(b.on))
}

export type Rescue = { short: number; left: number }

export function rescueBy(days: DayBalance[], items: CashFlowItem[], firstShort: number, mode: CashFlowMode): Rescue {
  const missingOn = (day: DayBalance) => sumOf(items.filter((item) => !counts(item, mode) || item.on > day.on))
  const after = days.slice(firstShort)
  const lowest = (balances: number[]) => Math.abs(Math.min(0, ...balances))
  return { short: lowest(after.map((day) => day.balance)), left: lowest(after.map((day) => day.balance + missingOn(day))) }
}

export function rescueText({ short, left }: Rescue, items: CashFlowItem[], shortOn: string, today: string): string {
  if (items.length === 0) {
    return '現在沒有可以請款或該催的款項。'
  }
  if (left === short) {
    return `圖上已經算進這些錢，全部收到，最多還是差 ${unbrokenMoney(left)}。`
  }
  const when = shortOn === today ? '今天' : `${monthDay(shortOn)} 前`
  return left === 0 ? `${when}全部收到，就補得回來。` : `${when}全部收到，最多還差 ${unbrokenMoney(left)}。`
}

export function collectNote({ kind, originalOn, overdue, longOverdueDays }: CashFlowItem): string {
  const day = monthDay(originalOn)
  if (kind === 'billing_ready') {
    return '可以請款，約一週後收'
  }
  if (kind === 'retention') {
    return '可以請款，保留款到期'
  }
  if (kind === 'deposit') {
    return `押金該退了，原預計 ${day}`
  }
  if (longOverdueDays) {
    return `逾期 ${longOverdueDays} 天，原應 ${day} 收`
  }
  return overdue ? `逾期，原應 ${day} 收` : `已請款，${day} 前付`
}

type Scale = { top: number; bottom: number }

export function balanceScale(days: DayBalance[], opening: number): Scale {
  const values = [0, opening, ...days.map(({ balance }) => balance)]
  const top = Math.max(...values)
  const bottom = Math.min(...values)
  return top === bottom ? { top: 1, bottom: 0 } : { top, bottom }
}

export function heightOf(value: number, { top, bottom }: Scale): number {
  return Math.round(((top - value) / (top - bottom)) * 10000) / 100
}

export function balanceLine(days: DayBalance[], opening: number, scale: Scale, from: number, to: number): string {
  if (from >= to) {
    return ''
  }
  const before = from === 0 ? opening : days[from - 1].balance
  const steps = days.slice(from, to).map(({ balance }, index) => `V${heightOf(balance, scale)}H${from + index + 1}`)
  return `M${from} ${heightOf(before, scale)}${steps.join('')}`
}

export function areaShape(days: DayBalance[], scale: Scale, side: 'above' | 'below'): string {
  const zero = heightOf(0, scale)
  const across = (index: number) => `${Math.round((index / days.length) * 10000) / 100}%`
  const points = days.flatMap(({ balance }, index) => {
    const edge = heightOf(side === 'above' ? Math.max(0, balance) : Math.min(0, balance), scale)
    return [`${across(index)} ${edge}%`, `${across(index + 1)} ${edge}%`]
  })
  return `polygon(0% ${zero}%, ${points.join(', ')}, 100% ${zero}%)`
}
