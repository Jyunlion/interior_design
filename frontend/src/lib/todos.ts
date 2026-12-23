import { formatDay } from './schedule.ts'

export const caseTodosAnchor = 'case-todos'

export type DueState = 'overdue' | 'today' | 'upcoming' | 'none'

export function daysBetween(from: string, to: string): number {
  const [fy, fm, fd] = from.split('-').map(Number)
  const [ty, tm, td] = to.split('-').map(Number)
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86_400_000)
}

export function dueState(dueOn: string, today: string): DueState {
  if (!dueOn) {
    return 'none'
  }
  if (dueOn < today) {
    return 'overdue'
  }
  return dueOn === today ? 'today' : 'upcoming'
}

export function dueLabel(dueOn: string, today: string): string {
  switch (dueState(dueOn, today)) {
    case 'none':
      return ''
    case 'overdue':
      return `逾期 ${daysBetween(dueOn, today)} 天`
    case 'today':
      return '今天'
    default:
      return daysBetween(today, dueOn) === 1 ? '明天' : formatDay(dueOn)
  }
}

function monthDay(iso: string): string {
  const [, month, day] = new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Asia/Taipei' }).split('-')
  return `${Number(month)}/${Number(day)}`
}

export function ackLabel(todo: { designerAckAt: string | null; designerAckNote: string }): string {
  if (!todo.designerAckAt) {
    return ''
  }
  const label = `已回覆收到 ${monthDay(todo.designerAckAt)}`
  return todo.designerAckNote ? `${label}：${todo.designerAckNote}` : label
}

export function clientDoneLabel(todo: { doneAt: string | null; clientDoneBy: string }): string {
  if (!todo.doneAt || !todo.clientDoneBy) {
    return ''
  }
  return `業主已完成 ${monthDay(todo.doneAt)}（${todo.clientDoneBy}）`
}
