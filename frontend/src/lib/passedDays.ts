import { orderFirst } from './decideText.ts'

const bestBefore = /最好在 (\d{1,2})\/(\d{1,2})（.）前決定/g

function dayNear(month: string, day: string, today: string): string {
  const year = Number(today.slice(0, 4))
  const days = [year - 1, year, year + 1].map((candidate) => `${candidate}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`)
  const away = (date: string) => Math.abs(Date.parse(date) - Date.parse(today))
  return days.reduce((nearest, date) => (away(date) < away(nearest) ? date : nearest))
}

export function withoutPassedDays(text: string, today: string): string {
  return text.replace(bestBefore, (kept, month: string, day: string) => (dayNear(month, day, today) < today ? orderFirst : kept))
}
