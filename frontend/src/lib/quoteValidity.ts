import { addDays } from './schedule.ts'

export const quoteValidDays = 30
export const maxQuoteValidDaysAway = 365

export function formatValidUntil(isoDate: string): string {
  return isoDate.replaceAll('-', '/')
}

export function extendedValidUntil(validUntil: string, today: string): string {
  const from = validUntil > today ? validUntil : today
  return addDays(from, quoteValidDays)
}
