const closingMonths = new Set(['11', '12', '01', '02'])

export function showYearEndEntry(today: string): boolean {
  return closingMonths.has(today.slice(5, 7))
}

export function defaultYearEndYear(today: string): string {
  const year = Number(today.slice(0, 4))
  const month = Number(today.slice(5, 7))
  return String(month <= 2 ? year - 1 : year)
}

export function yearEndVisible<T>(items: T[], expanded: boolean, limit = 10): T[] {
  return expanded ? items : items.slice(0, limit)
}
