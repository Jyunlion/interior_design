import { annualYearOptions } from './annualSummary.ts'
import { monthTitle } from './siteDiary.ts'
import { taxPeriodLabel, taxPeriodOptions } from './taxPeriod.ts'

export type PeriodChoice = { value: string; label: string }

export function withPeriod(newestFirst: PeriodChoice[], shown: PeriodChoice): PeriodChoice[] {
  return newestFirst.some(({ value }) => value === shown.value) ? newestFirst : [...newestFirst, shown].sort((a, b) => b.value.localeCompare(a.value))
}

export function monthChoices(today: string, month: string): PeriodChoice[] {
  const thisMonth = today.slice(0, 7)
  const months = annualYearOptions(today).flatMap((year) => Array.from({ length: 12 }, (_, back) => `${year}-${String(12 - back).padStart(2, '0')}`))
  return withPeriod(
    months.filter((value) => value <= thisMonth).map((value) => ({ value, label: monthTitle(value) })),
    { value: month, label: monthTitle(month) },
  )
}

export function yearChoices(today: string, year: string): PeriodChoice[] {
  return withPeriod(
    annualYearOptions(today).map((value) => ({ value, label: `${value} 年` })),
    { value: year, label: `${year} 年` },
  )
}

export function taxPeriodChoices(today: string, period: string): PeriodChoice[] {
  return withPeriod(
    taxPeriodOptions(today).map(({ period: value, label }) => ({ value, label })),
    { value: period, label: taxPeriodLabel(period) },
  )
}

export function besidePeriod(newestFirst: PeriodChoice[], value: string): { earlier?: PeriodChoice; later?: PeriodChoice } {
  const at = newestFirst.findIndex((choice) => choice.value === value)
  return { earlier: newestFirst[at + 1], later: newestFirst[at - 1] }
}
