import type { AppointmentInput, AppointmentReply, Case } from '../api/types.ts'
import { clientGreeting } from './clientMessages.ts'
import { addDays, formatDay } from './schedule.ts'

export const appointmentTitles = ['見面', '丈量', '選材', '水電確認', '木作確認', '驗收', '點交', '家電進場']

type When = Pick<AppointmentInput, 'startsOn' | 'startsAt'>

export function appointmentWhen(appointment: When): string {
  return appointment.startsAt ? `${formatDay(appointment.startsOn)} ${appointment.startsAt}` : formatDay(appointment.startsOn)
}

export function appointmentDayLabel(startsOn: string, today: string): string {
  if (startsOn === today) {
    return '今天'
  }
  return startsOn === addDays(today, 1) ? '明天' : ''
}

export function upcomingAppointments<T extends When>(appointments: T[], today: string): T[] {
  return appointments.filter((appointment) => appointment.startsOn >= today)
}

export type ReplyState = { label: string; tone: 'ok' | 'reschedule' | 'none' }

export function appointmentReplyState({ reply, agreed }: { reply: Pick<AppointmentReply, 'status'> | null; agreed: boolean }): ReplyState {
  if (!reply && agreed) {
    return { label: '已約好', tone: 'ok' }
  }
  if (!reply) {
    return { label: '業主還沒回覆', tone: 'none' }
  }
  return reply.status === 'ok' ? { label: '業主可以到', tone: 'ok' } : { label: '業主想改時間', tone: 'reschedule' }
}

export function appointmentMessage(
  caseData: Pick<Case, 'name' | 'clientName' | 'address'>,
  appointment: AppointmentInput & { id?: number; reply?: AppointmentReply | null },
  link: string,
): string {
  const place = appointment.place || caseData.address.trim()
  const asksForReply = link !== '' && !appointment.reply && !appointment.agreed
  const landing = asksForReply && appointment.id ? `${link}#client-todo-appointment-${appointment.id}` : link
  const lines = [
    `${clientGreeting(caseData)}，提醒您「${caseData.name}」有一個需要您親自到場的行程：`,
    `日期：${appointmentWhen(appointment)}`,
    `事項：${appointment.title}`,
    place && `地點：${place}`,
    appointment.note && `備註：${appointment.note}`,
    link && `所有到場行程與施工進度都在這裡：\n${landing}`,
    asksForReply && '方便的話請在連結裡按「可以到」或「想改時間」回覆我，謝謝！',
  ]
  return lines.filter(Boolean).join('\n')
}

type ReplyTime = Pick<AppointmentReply, 'startsOn' | 'startsAt'>

export const maxReplyMessageLength = 100

export function replyDateChips(appointment: Pick<AppointmentInput, 'startsOn'>, today: string): { label: string; value: string }[] {
  const later = addDays(appointment.startsOn, 7)
  return [
    { label: '明天', value: addDays(today, 1) },
    { label: '後天', value: addDays(today, 2) },
    { label: '這個週末', value: nextSaturday(today) },
    { label: '晚一週', value: later },
  ]
}

function nextSaturday(today: string): string {
  const [year, month, day] = today.split('-').map(Number)
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay()
  return addDays(today, weekday === 6 ? 7 : 6 - weekday)
}

export function replyStatusText(reply: AppointmentReply | null): string {
  if (!reply) {
    return ''
  }
  return reply.status === 'ok' ? '已回覆可以到' : `已請求改到 ${appointmentWhen(reply)}`
}

export function rescheduledTime(appointment: Pick<AppointmentInput, 'startsAt'>, reply: ReplyTime): When {
  return { startsOn: reply.startsOn, startsAt: reply.startsAt || appointment.startsAt }
}

export function appointmentReplyMessage(
  caseData: Pick<Case, 'name'>,
  appointment: Pick<AppointmentInput, 'title' | 'startsOn' | 'startsAt'>,
  reply: Pick<AppointmentReply, 'by' | 'startsOn' | 'startsAt'>,
  accepted: boolean,
): string {
  const greeting = reply.by.trim() ? `${reply.by.trim()}您好` : '您好'
  if (accepted) {
    return `${greeting}，「${caseData.name}」的${appointment.title}已改到 ${appointmentWhen(rescheduledTime(appointment, reply))}，到時見！`
  }
  return `${greeting}，收到您想把「${caseData.name}」的${appointment.title}改到 ${appointmentWhen(reply)}，我確認後再跟您說。`
}
