import type { CrewLaborDay, ShareCrew, ShareLeave, SiteLeave, VisitLeave } from '../api/types.ts'
import { formatShortDateTime, timeInTaipei } from './format.ts'

export const leaveTitle = '離開前看一眼'

const headingHomeFrom = '12:00'
const nightShiftEnds = '05:00'

export function headingHome(now = new Date()): boolean {
  const time = timeInTaipei(now.toISOString())
  return time >= headingHomeFrom || time < nightShiftEnds
}

export function asksLeave({ leave, doneAt }: Pick<ShareCrew, 'leave' | 'doneAt'>): boolean {
  return leave !== undefined && !leave.answer && (doneAt !== null || headingHome())
}

export function leaveAnswerText({ by, at, last }: SiteLeave): string {
  return `✓ ${timeInTaipei(at)} ${by}${last ? '最後離開，看過都好了' : '離開前看過，都好了'}`
}

export type LeaveChoice = { last: boolean; label: string }

export function leaveChoices({ lines, lastLines, alone }: Pick<ShareLeave, 'lines' | 'lastLines' | 'alone'>): LeaveChoice[] {
  if (lastLines.length === 0) {
    return [{ last: false, label: '都好了' }]
  }
  if (alone) {
    return [{ last: true, label: '都好了' }]
  }
  const lastOne = { last: true, label: '都好了，我最後走' }
  return lines.length > 0 ? [{ last: false, label: '都好了，還有人在' }, lastOne] : [lastOne]
}

function leftText({ at, last }: SiteLeave): string {
  return `${formatShortDateTime(at)} ${last ? '最後離開' : '離開前'}看過，都好了`
}

export function laborDayLeaveText({ leave }: Pick<CrewLaborDay, 'leave'>): string {
  return leave ? leftText(leave) : ''
}

export function leaveRecordText(leave: VisitLeave): string {
  return `${leave.by} ${leftText(leave)}`
}

export function asksEveryDay({ labor, doneAt }: Pick<ShareCrew, 'labor' | 'doneAt'>): boolean {
  return !labor && doneAt === null
}
