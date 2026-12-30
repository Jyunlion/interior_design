import type { CaseSummary, ChangeOrder } from '../api/types.ts'
import { changeOrderNeedsReminder, daysWaitingSince, waitedTooLong } from './clientReminders.ts'
import { remindedRecently } from './clientTodoReminders.ts'

type CrewFlags = Pick<CaseSummary, 'crewChangeDrafts' | 'crewResultsToTell' | 'changeOrdersToShift'>

export type ChangeOrderGroups = Record<'yours' | 'client' | 'signed' | 'returned' | 'parked', ChangeOrder[]>

export function changeOrderWaitedDays(order: ChangeOrder, today: string): number {
  return Math.max(0, daysWaitingSince((order.status === 'draft' ? order.createdAt : (order.decidedAt ?? order.sentAt)) ?? order.createdAt, today))
}

export function crewWaitsFor(order: ChangeOrder, { crewChangeDrafts = [], crewResultsToTell = [] }: CrewFlags): boolean {
  return (order.status === 'draft' ? crewChangeDrafts : crewResultsToTell).includes(order.id)
}

export function waitsForShift(order: ChangeOrder, { changeOrdersToShift = [] }: CrewFlags): boolean {
  return changeOrdersToShift.includes(order.id)
}

export function groupChangeOrders(orders: ChangeOrder[], flags: CrewFlags, today: string): ChangeOrderGroups {
  const groups: ChangeOrderGroups = { yours: [], client: [], signed: [], returned: [], parked: [] }
  for (const order of orders) {
    const yours = crewWaitsFor(order, flags) || waitsForShift(order, flags) || (order.status === 'draft' && !order.parked)
    if (yours) {
      groups.yours.push(order)
    }
    if (order.status === 'sent') {
      groups.client.push(order)
    } else if (order.status === 'approved') {
      groups.signed.push(order)
    } else if (!yours) {
      groups[order.status === 'draft' ? 'parked' : 'returned'].push(order)
    }
  }
  const longestFirst = (a: ChangeOrder, b: ChangeOrder) => changeOrderWaitedDays(b, today) - changeOrderWaitedDays(a, today)
  groups.client.sort(longestFirst)
  groups.yours.sort((a, b) => Number(crewWaitsFor(b, flags)) - Number(crewWaitsFor(a, flags)) || longestFirst(a, b))
  return groups
}

export function changeOrderReminderDue(order: ChangeOrder, today: string): boolean {
  return (changeOrderNeedsReminder(order, today) || waitedTooLong(changeOrderWaitedDays(order, today))) && !remindedRecently(order, today)
}
