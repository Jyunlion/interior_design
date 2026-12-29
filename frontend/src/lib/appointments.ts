import type { Appointment, AppointmentInput, AppointmentReply, Case } from '../api/types.ts'
import { toClient, toCaseClient } from './myWords.ts'
import { formatDay, addDays } from './dateText.ts'
import { sentAtText } from './linkOpens.ts'
import type { When } from './appointmentDays.ts'

export const appointmentTitles = ['見面', '丈量', '選材', '水電確認', '木作確認', '驗收', '點交', '家電進場']

export function appointmentWhen(appointment: When): string {
  return appointment.startsAt ? `${formatDay(appointment.startsOn)} ${appointment.startsAt}` : formatDay(appointment.startsOn)
}

export type ReplyState = { label: string; tone: 'ok' | 'reschedule' | 'none' | 'waiting' }

type Asked = Partial<Pick<Appointment, 'sentAt' | 'sendUnknown' | 'seenAt'>>

export const movingText = '已告訴對方要改時間'

function askedState({ sentAt, sendUnknown, seenAt }: Asked): ReplyState {
  if (seenAt) {
    return { label: '業主看過，還沒回覆', tone: 'waiting' }
  }
  if (sentAt) {
    return { label: `${sentAtText(sentAt)}，還沒回覆`, tone: 'waiting' }
  }
  return { label: sendUnknown ? '業主還沒回覆' : '還沒傳給業主', tone: 'none' }
}

export function isFirstAsk({ reply, agreed, sentAt, sendUnknown }: Asked & { reply?: unknown; agreed: boolean }): boolean {
  return !reply && !agreed && !sentAt && !sendUnknown
}

export function appointmentReplyState({ reply, agreed, moving, ...asked }: Asked & { reply: Pick<AppointmentReply, 'status'> | null; agreed: boolean; moving?: boolean }): ReplyState {
  if (moving && reply?.status !== 'reschedule') {
    return { label: movingText, tone: 'none' }
  }
  if (!reply && agreed) {
    return { label: '已約好', tone: 'ok' }
  }
  if (!reply) {
    return askedState(asked)
  }
  return reply.status === 'ok' ? { label: '業主可以到', tone: 'ok' } : { label: '業主想改時間', tone: 'reschedule' }
}

export function appointmentMessage(
  caseData: Pick<Case, 'name' | 'clientName' | 'address'>,
  appointment: AppointmentInput & Asked & { id?: number; reply?: AppointmentReply | null },
  link: string,
): string {
  const place = appointment.place || caseData.address.trim()
  const unanswered = !appointment.reply && !appointment.agreed
  const asksForReply = link !== '' && unanswered
  const landing = asksForReply && appointment.id ? `${link}#client-todo-appointment-${appointment.id}` : link
  const lines = [
    isFirstAsk(appointment) ? `想跟您約「${caseData.name}」${appointment.title}的時間：` : `提醒您「${caseData.name}」有一個需要您親自到場的行程：`,
    `日期：${appointmentWhen(appointment)}`,
    `事項：${appointment.title}`,
    place && `地點：${place}`,
    appointment.note && `備註：${appointment.note}`,
    link && `所有到場行程與施工進度都在這裡：\n${landing}`,
    asksForReply && '方便的話請在連結裡按「可以到」或「想改時間」回覆我，謝謝！',
    unanswered && !link && '這個時間可以的話回我一聲，不方便我們再改，謝謝！',
  ]
  return toCaseClient(caseData, lines.filter(Boolean).join('\n'))
}

export type ReplyTime = Pick<AppointmentReply, 'startsOn' | 'startsAt'>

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
  if (accepted) {
    return toClient(reply.by.trim(), `「${caseData.name}」的${appointment.title}已改到 ${appointmentWhen(rescheduledTime(appointment, reply))}，到時見！`)
  }
  return toClient(reply.by.trim(), `收到您想把「${caseData.name}」的${appointment.title}改到 ${appointmentWhen(reply)}，我確認後再跟您說。`)
}

const districtOnlyLength = 7
const exactPlace = /[路街道巷弄號段村里\d]/

export function lacksExactPlace(address: string): boolean {
  const text = address.replace(/\s/g, '')
  return text.length <= districtOnlyLength && !exactPlace.test(text)
}
