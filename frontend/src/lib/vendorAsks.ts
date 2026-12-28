import type { MaterialOrder } from '../api/types.ts'
import { remindAgainDays } from './clientTodoReminders.ts'
import { formatShortDate } from './format.ts'
import { daysBetween } from './todos.ts'
import { addDays } from './dateText.ts'

type AskedOrder = Pick<MaterialOrder, 'askedOn' | 'crewStartsOn' | 'arrivedOn'>

function silentDays({ askedOn, crewStartsOn }: AskedOrder, today: string): number {
  const days = askedOn ? daysBetween(askedOn, today) : 0
  const crewIsNext = crewStartsOn !== '' && crewStartsOn <= addDays(today, 1)
  return days >= (crewIsNext ? 1 : remindAgainDays) ? days : 0
}

export function waitsForVendor(order: AskedOrder, today: string): boolean {
  return Boolean(order.askedOn) && order.arrivedOn === '' && silentDays(order, today) === 0
}

export function askedText(order: AskedOrder, today: string): string {
  if (!order.askedOn || order.arrivedOn) {
    return ''
  }
  const days = silentDays(order, today)
  return `${formatShortDate(order.askedOn)} 問過${days > 0 ? `，${days} 天沒回` : ''}`
}
