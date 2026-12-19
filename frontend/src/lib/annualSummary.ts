const yearPattern = /^\d{4}$/

function yearOf(today: string): number {
  return Number(today.slice(0, 4))
}

export function defaultAnnualYear(today: string): string {
  const year = yearOf(today)
  return String(today.slice(5, 7) === '01' ? year - 1 : year)
}

export function isAnnualYear(value: string, today: string): boolean {
  return yearPattern.test(value) && Number(value) >= 2000 && Number(value) <= yearOf(today)
}

export function annualYearOptions(today: string, count = 5): string[] {
  const year = yearOf(today)
  return Array.from({ length: count }, (_, back) => String(year - back))
}

export function annualMonthLabel(month: string): string {
  return `${Number(month.slice(5, 7))} 月`
}
