import { formatMoney } from './format.ts'

const digitValues: Record<string, number> = { 零: 0, 〇: 0, 一: 1, 二: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 }
const unitValues: Record<string, number> = { 十: 10, 百: 100, 千: 1000 }
const rangeSeparator = /[-–—－~～〜至到]/
const looseWords = /大約|大概|差不多|約|左右|上下|以內|內|以下|以上|之間|不超過|最多|最高|預算|NT\$?|\$|,|\s/gi
const noUpperEnd = /以上|起跳|起$|至少|最少|最低/
const maxBudget = 1_000_000_000
const yuanThreshold = 10000

const vagueAfterNumber = /([\d零〇一二兩三四五六七八九十百千])[多幾來]/g

export const maxBudgetTextLength = 40

export const budgetChoices = ['100 萬以內', '100-150 萬', '150-200 萬', '200-300 萬', '300 萬以上']

export type IntakeBudget = { budget: number; budgetText: string }

export function formatBudget(budget: number): string {
  if (budget <= 0) {
    return ''
  }
  const wan = budget / 10000
  return Number.isInteger(wan) ? `${formatMoney(budget)}（${wan} 萬）` : formatMoney(budget)
}

export function normalizedNumberText(text: string): string {
  return text
    .replace(/[\uFF10-\uFF19\uFF0E\uFF0C]/g, (char) => String.fromCharCode(char.charCodeAt(0) - 0xfee0))
    .replace(/^\s*(大約|約)/, '')
    .replace(/NT\$|\$|,|\s/gi, '')
}

export function parseBudget(text: string): number | null {
  const normalized = normalizedNumberText(text)
  if (normalized === '') {
    return 0
  }
  const match = /^(\d+(?:\.\d+)?)(萬元|萬|元)?$/.exec(normalized)
  if (!match) {
    return null
  }
  const value = Number(match[1])
  const inYuan = match[2] === '元' || (match[2] === undefined && value > yuanThreshold)
  const amount = Math.round(inYuan ? value : value * 10000)
  return amount <= maxBudget ? amount : null
}

export function typedBudgetUnit(text: string): '萬' | '元' | '' {
  const typed = normalizedNumberText(text)
  if (/[萬元]/.test(typed)) {
    return ''
  }
  return Number(typed) > yuanThreshold ? '元' : '萬'
}

export function budgetFieldText(budget: number): string {
  return budget > yuanThreshold * 10000 ? String(budget) : wanFromBudget(budget)
}

export function wanFromBudget(budget: number): string {
  return budget > 0 ? String(budget / 10000) : ''
}

function normalized(text: string): string {
  return text.normalize('NFKC').replace(looseWords, '').replace(vagueAfterNumber, '$1')
}

function numberBeforeWan(text: string): number | null {
  const tokens = text.match(/\d+(\.\d+)?|[零〇一二兩三四五六七八九十百千]/g) ?? []
  if (tokens.length === 0 || tokens.join('') !== text) {
    return null
  }
  let total = 0
  let pending: number | null = null
  let lastUnit = 1
  for (const token of tokens) {
    const unit = unitValues[token]
    if (unit) {
      total += (pending ?? 1) * unit
      pending = null
      lastUnit = unit
      continue
    }
    const digit: number = digitValues[token] ?? Number(token)
    if (pending) {
      return null
    }
    pending = digit
    lastUnit = digit === 0 ? 1 : lastUnit
  }
  return total + (pending ?? 0) * (lastUnit >= 100 ? lastUnit / 10 : 1)
}

function looseAmount(text: string): number | null {
  const match = /^(.+?)(萬元|萬|元)?$/.exec(text)
  const value = match ? numberBeforeWan(match[1]) : null
  if (!match || value === null) {
    return null
  }
  const inYuan = match[2] === '元' || (match[2] === undefined && value > yuanThreshold)
  return Math.round(inYuan ? value : value * 10000)
}

function rangeEnds(text: string): string[] {
  return normalized(text).split(rangeSeparator)
}

export function readIntakeBudget(text: string): IntakeBudget | null {
  const trimmed = text.trim()
  const exact = parseBudget(trimmed)
  if (exact !== null) {
    return { budget: exact, budgetText: '' }
  }
  const amounts = rangeEnds(trimmed).map(looseAmount)
  const budget = amounts.includes(null) || noUpperEnd.test(trimmed) ? 0 : Math.max(...amounts.map((amount) => amount ?? 0))
  return budget <= maxBudget ? { budget, budgetText: trimmed } : null
}

function amountPrefix(budgetText: string): string {
  return rangeEnds(budgetText).length > 1 ? '最高' : '約'
}

export function intakeBudgetPreview(text: string): string {
  const read = readIntakeBudget(text)
  if (!read) {
    return ''
  }
  if (read.budget > 0) {
    return `${amountPrefix(read.budgetText)} ${formatMoney(read.budget)}`
  }
  return read.budgetText && '會照您寫的內容傳給設計師'
}

export function intakeBudgetText({ budget, budgetText = '' }: { budget: number; budgetText?: string }): string {
  const amount = budget > 0 ? `${amountPrefix(budgetText)} ${formatBudget(budget)}` : ''
  const parts = [budgetText, amount].filter(Boolean)
  return parts.length > 0 ? `預算：${parts.join('，')}` : ''
}
