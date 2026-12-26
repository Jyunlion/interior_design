import type { TodoDueOffset } from '../api/types.ts'
import { addDays } from './dateText.ts'

export const maxDaysBefore = 60

export const noDueOffset: TodoDueOffset = { anchor: '', daysBefore: 0 }

export const anchorLabels: Record<Exclude<TodoDueOffset['anchor'], ''>, string> = { start: '開工', finish: '完工' }

export function validDueOffset({ anchor, daysBefore }: TodoDueOffset): boolean {
  if (anchor === '') {
    return daysBefore === 0
  }
  if (anchor !== 'start' && anchor !== 'finish') {
    return false
  }
  return Number.isInteger(daysBefore) && daysBefore >= 0 && daysBefore <= maxDaysBefore
}

export function dueOnFromOffset(offset: TodoDueOffset, startOn: string, finishOn: string): string {
  const anchorDay = offset.anchor === 'start' ? startOn : offset.anchor === 'finish' ? finishOn : ''
  if (!/^\d{4}-\d{2}-\d{2}$/.test(anchorDay) || !validDueOffset(offset)) {
    return ''
  }
  return addDays(anchorDay, -offset.daysBefore)
}

export function dueOffsetLabel({ anchor, daysBefore }: TodoDueOffset): string {
  if (anchor === '') {
    return ''
  }
  return daysBefore === 0 ? `${anchorLabels[anchor]}當天` : `${anchorLabels[anchor]}前 ${daysBefore} 天`
}
