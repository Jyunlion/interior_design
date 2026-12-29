export type TaxPeriodOption = { period: string; label: string }

const periodPattern = /^(\d{4})-(0[13579]|11)$/

function periodOf(year: number, startMonth: number): string {
  return `${year}-${String(startMonth).padStart(2, '0')}`
}

function currentPeriodStart(today: string): { year: number; month: number } {
  const month = Number(today.slice(5, 7))
  return { year: Number(today.slice(0, 4)), month: month % 2 === 0 ? month - 1 : month }
}

function shiftPeriod({ year, month }: { year: number; month: number }, back: number): { year: number; month: number } {
  const index = year * 12 + (month - 1) - back * 2
  return { year: Math.floor(index / 12), month: (index % 12) + 1 }
}

export function isTaxPeriod(value: string): boolean {
  return periodPattern.test(value)
}

export function taxPeriodLabel(period: string): string {
  const year = Number(period.slice(0, 4))
  const month = Number(period.slice(5, 7))
  return `${year} 年 ${month}–${month + 1} 月`
}

export function defaultTaxPeriod(today: string): string {
  const previous = shiftPeriod(currentPeriodStart(today), 1)
  return periodOf(previous.year, previous.month)
}

export function isCurrentTaxPeriod(period: string, today: string): boolean {
  const { year, month } = currentPeriodStart(today)
  return period === periodOf(year, month)
}

export function taxPeriodOptions(today: string, count = 12): TaxPeriodOption[] {
  const current = currentPeriodStart(today)
  return Array.from({ length: count }, (_, back) => {
    const { year, month } = shiftPeriod(current, back)
    const period = periodOf(year, month)
    return { period, label: taxPeriodLabel(period) }
  })
}
