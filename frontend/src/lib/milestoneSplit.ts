import type { MilestoneInput } from '../api/types.ts'
import { halfWidth } from './format.ts'
import { siteStage } from './items.ts'
import { tradeKey } from './tradeKey.ts'

export type SplitStep = { name: string; percent: number; trades?: string[]; suffix?: string }

export type SplitPreset = { key: string; label: string; steps: SplitStep[] }

export const splitPresets: SplitPreset[] = [
  {
    key: 'three',
    label: '3 期 30/40/30',
    steps: [
      { name: '簽約', percent: 30 },
      { name: '木作進場', percent: 40, trades: ['木作'], suffix: '進場' },
      { name: '完工驗收', percent: 30 },
    ],
  },
  {
    key: 'four',
    label: '4 期 30/30/30/10',
    steps: [
      { name: '簽約', percent: 30 },
      { name: '水電完成', percent: 30, trades: ['水電'], suffix: '完成' },
      { name: '木作完成', percent: 30, trades: ['木作'], suffix: '完成' },
      { name: '驗收尾款', percent: 10 },
    ],
  },
  {
    key: 'five',
    label: '5 期 20/30/30/15/5',
    steps: [
      { name: '簽約', percent: 20 },
      { name: '拆除水電完成', percent: 30, trades: ['拆除', '水電'], suffix: '完成' },
      { name: '木作完成', percent: 30, trades: ['木作'], suffix: '完成' },
      { name: '完工驗收', percent: 15 },
      { name: '保固金', percent: 5 },
    ],
  },
  {
    key: 'six',
    label: '6 期 內政部範本',
    steps: [
      { name: '開工前', percent: 20 },
      { name: '完成 1/3', percent: 20 },
      { name: '完成 2/3', percent: 20 },
      { name: '完工', percent: 20 },
      { name: '驗收點交', percent: 15 },
      { name: '保固金', percent: 5 },
    ],
  },
]

export type QuoteTradeAmount = { trade: string; amount: number }

export type StepRename = { from: string; to: string }

export type TradeSteps = { steps: SplitStep[]; renamed: StepRename[] }

const neutralStepNames = ['施工中期', '施工後期']

type QuoteTrade = { key: string; amount: number; stage: number; order: number }

function quoteTrades(items: QuoteTradeAmount[]): QuoteTrade[] {
  const byKey = new Map<string, QuoteTrade>()
  for (const item of items) {
    const key = tradeKey(item.trade)
    if (key === '') {
      continue
    }
    const existing = byKey.get(key) ?? { key, amount: 0, stage: siteStage(key), order: byKey.size }
    existing.amount += item.amount
    byKey.set(key, existing)
  }
  return [...byKey.values()].filter((trade) => trade.amount > 0)
}

function largestLaterTrade(candidates: QuoteTrade[], fromStage: number): QuoteTrade | undefined {
  return candidates
    .filter((trade) => trade.stage >= fromStage)
    .sort((a, b) => b.amount - a.amount || a.stage - b.stage || a.order - b.order)[0]
}

export function stepsForQuoteTrades(steps: SplitStep[], items: QuoteTradeAmount[]): TradeSteps {
  const trades = quoteTrades(items)
  if (trades.length === 0) {
    return { steps, renamed: [] }
  }
  const has = (name: string) => trades.find((trade) => trade.key === tradeKey(name))
  const reserved = new Set(steps.flatMap((step) => step.trades ?? []).map(tradeKey).filter((key) => has(key)))
  const used = new Set<string>()
  const renamed: StepRename[] = []
  let lastStage = -Infinity
  let neutralCount = 0
  const resolved = steps.map((step) => {
    if (!step.trades || step.trades.length === 0) {
      return step
    }
    const present = step.trades.map((trade) => has(trade)).filter((trade): trade is QuoteTrade => trade !== undefined)
    let name: string
    if (present.length > 0) {
      name = present.length === step.trades.length ? step.name : `${present.map((trade) => trade.key).join('')}${step.suffix ?? ''}`
      present.forEach((trade) => used.add(trade.key))
      lastStage = Math.max(lastStage, ...present.map((trade) => trade.stage))
    } else {
      const replacement = largestLaterTrade(trades.filter((trade) => !used.has(trade.key) && !reserved.has(trade.key)), lastStage)
      if (replacement) {
        name = `${replacement.key}${step.suffix ?? ''}`
        used.add(replacement.key)
        lastStage = replacement.stage
      } else {
        name = neutralStepNames[neutralCount] ?? `${neutralStepNames[0]} ${neutralCount + 1}`
        neutralCount++
      }
    }
    if (name !== step.name) {
      renamed.push({ from: step.name, to: name })
    }
    return { name, percent: step.percent }
  })
  return { steps: resolved, renamed }
}

export function renamedStepsText(renamed: StepRename[]): string {
  return renamed.map((rename) => `「${rename.from}」改叫「${rename.to}」`).join('、')
}

const milliPerPercent = 1000
const wholeMilliPercent = 100 * milliPerPercent

export function toMilliPercent(percent: number): number {
  return Math.round(percent * milliPerPercent)
}

export function remainingMilliPercent(others: Pick<MilestoneInput, 'percentMilli'>[]): number | undefined {
  const shares = others.flatMap((other) => other.percentMilli ?? [])
  const left = wholeMilliPercent - shares.reduce((sum, share) => sum + share, 0)
  return shares.length === others.length && left >= 0 ? left : undefined
}

export function amountOfPercent(total: number, percent: number): number {
  return Math.round((total * toMilliPercent(percent)) / wholeMilliPercent)
}

export function splitByPercents(total: number, steps: SplitStep[]): MilestoneInput[] {
  let allocated = 0
  return steps.map((step, index) => {
    const amount = index === steps.length - 1 ? total - allocated : Math.min(amountOfPercent(total, step.percent), total - allocated)
    allocated += amount
    return { name: step.name, amount, percentMilli: toMilliPercent(step.percent) }
  })
}

export function percentOf(amount: number, total: number): number | null {
  if (total <= 0) {
    return null
  }
  return Math.round((amount * 1000) / total) / 10
}

export function percentText(amount: number, total: number): string {
  const percent = percentOf(amount, total)
  return percent === null ? '' : `${percent}%`
}

export function parsePercent(text: string): number | null {
  const cleaned = halfWidth(text).replace(/[%\s]/g, '')
  if (!/^\d+(\.\d+)?$/.test(cleaned)) {
    return null
  }
  const value = Number(cleaned)
  return value <= 100 ? value : null
}

const percentPattern = /(\d{1,3}(?:\.\d+)?)\s*[%％]/g

export function termsSchedule(terms: string): number[] | null {
  const values = Array.from(terms.matchAll(percentPattern), (match) => Number(match[1])).filter((value) => value > 0 && value <= 100)
  for (let start = 0; start < values.length; start++) {
    let sum = 0
    for (let end = start; end < values.length && sum < 100; end++) {
      sum += values[end]
      if (sum === 100 && end > start) {
        return values.slice(start, end + 1)
      }
    }
  }
  return null
}

export function sameSchedule(terms: number[], amounts: number[], total: number): boolean {
  if (terms.length !== amounts.length || total <= 0) {
    return false
  }
  return terms.every((percent, index) => Math.abs(percent - ((amounts[index] ?? 0) * 100) / total) <= 1)
}

export function termsMismatchWarning(terms: string, amounts: number[], total: number): string {
  const schedule = termsSchedule(terms)
  if (!schedule || amounts.length === 0 || sameSchedule(schedule, amounts, total)) {
    return ''
  }
  return `報價條款寫的分期是 ${schedule.join('/')}，和付款節點不同，業主兩邊都看得到。`
}
