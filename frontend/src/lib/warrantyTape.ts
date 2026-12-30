import type { Warranty } from '../api/types.ts'
import { addDays } from './dateText.ts'

const dayMs = 86_400_000

const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / dayMs)

const percent = (days: number, scale: number) => Math.min(100, Math.max(0, (days / scale) * 100))

export type WarrantyLine = Warranty & { trade: string; months: number; note: string }

export type WarrantyStretch = { length: number; used: number }

type Period = Pick<Warranty, 'startsOn' | 'endsOn' | 'daysLeft'>

export function warrantyLines(warranty: Warranty & { months: number; items: WarrantyLine[] }): WarrantyLine[] {
  const differs = warranty.items.some(({ endsOn, note }) => endsOn !== warranty.endsOn || note)
  return differs ? [...warranty.items, { ...warranty, trade: '其他工程', note: '' }] : []
}

export function warrantyStretches(periods: Period[]): { today: number | null; stretches: WarrantyStretch[] } {
  const scale = Math.max(1, ...periods.map(({ startsOn, endsOn }) => daysBetween(startsOn, endsOn)))
  const [{ startsOn, endsOn, daysLeft }] = periods
  const gone = daysBetween(startsOn, addDays(endsOn, -daysLeft))
  return {
    today: gone >= 0 && gone <= scale ? percent(gone, scale) : null,
    stretches: periods.map((period) => {
      const days = daysBetween(period.startsOn, period.endsOn)
      return { length: percent(days, scale), used: percent(gone, days || 1) }
    }),
  }
}
