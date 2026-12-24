import { slashDate } from './dateText.ts'
import { addDays } from './schedule.ts'

export const quoteValidDays = 30
export const maxQuoteValidDaysAway = 365

export function formatValidUntil(isoDate: string): string {
  return slashDate(isoDate)
}

export function extendedValidUntil(validUntil: string, today: string): string {
  const from = validUntil > today ? validUntil : today
  return addDays(from, quoteValidDays)
}

export const quoteExpiringSoonDays = 3

function dayNumber(isoDate: string): number {
  return Date.parse(`${isoDate}T00:00:00Z`) / 86_400_000
}

export function quoteExpiresInDays(validUntil: string, today: string): number | null {
  if (!validUntil || validUntil < today) {
    return null
  }
  const days = Math.round(dayNumber(validUntil) - dayNumber(today))
  return days <= quoteExpiringSoonDays ? days : null
}
