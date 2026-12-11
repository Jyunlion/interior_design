import type { MilestoneInput } from '../api/types.ts'

export type SplitStep = { name: string; percent: number }

export type SplitPreset = { key: string; label: string; steps: SplitStep[] }

export const splitPresets: SplitPreset[] = [
  {
    key: 'three',
    label: '3 期 30/40/30',
    steps: [
      { name: '簽約', percent: 30 },
      { name: '木作進場', percent: 40 },
      { name: '完工驗收', percent: 30 },
    ],
  },
  {
    key: 'four',
    label: '4 期 30/30/30/10',
    steps: [
      { name: '簽約', percent: 30 },
      { name: '水電完成', percent: 30 },
      { name: '木作完成', percent: 30 },
      { name: '驗收尾款', percent: 10 },
    ],
  },
  {
    key: 'five',
    label: '5 期 20/30/30/15/5',
    steps: [
      { name: '簽約', percent: 20 },
      { name: '拆除水電完成', percent: 30 },
      { name: '木作完成', percent: 30 },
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

export function amountOfPercent(total: number, percent: number): number {
  return Math.round((total * percent) / 100)
}

export function splitByPercents(total: number, steps: SplitStep[]): MilestoneInput[] {
  let allocated = 0
  return steps.map((step, index) => {
    const amount = index === steps.length - 1 ? total - allocated : amountOfPercent(total, step.percent)
    allocated += amount
    return { name: step.name, amount }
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
  const cleaned = text.replace(/[%％\s]/g, '')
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
