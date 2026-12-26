import { timeInTaipei } from './format.ts'

export const wrapUpPath = '/wrap-up'

const startsAt = '16:00'

export function wrapUpTime(now = new Date()): boolean {
  return timeInTaipei(now.toISOString()) >= startsAt
}
